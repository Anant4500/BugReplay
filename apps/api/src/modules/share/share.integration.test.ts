import { randomUUID } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { createPrismaClient, type PrismaClient } from '@bugreplay/db';
import {
  chunkListSchema,
  newShareSchema,
  sessionDetailSchema,
  sharedRecordingSchema,
  type IngestBatch,
} from '@bugreplay/shared';
import { createStorage } from '@bugreplay/storage';
import { MemoryStore } from 'express-rate-limit';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import { createApp } from '../../app.ts';
import { loadApiEnv } from '../../env.ts';
import { createAccessTokens } from '../auth/access-token.ts';

const env = loadApiEnv();
const prisma = createPrismaClient(env.DATABASE_URL);
const storage = createStorage(env);
const accessTokens = createAccessTokens(env.JWT_ACCESS_SECRET);
const runId = randomUUID();
const website = 'https://shop.test';
const up = () => Promise.resolve();
const day = 24 * 60 * 60_000;

const buildApp = (db: PrismaClient = prisma) =>
  createApp({
    webOrigin: env.WEB_ORIGIN,
    jwtSecret: env.JWT_ACCESS_SECRET,
    prisma: db,
    storage,
    queueErrors: () => Promise.resolve(),
    queueDeletion: () => Promise.resolve(),
    queuePasswordEmail: () => Promise.resolve(),
    bcryptCost: 4,
    healthChecks: { database: up, redis: up, storage: up },
    limiterStore: () => new MemoryStore(),
    ingestUsage: {
      getToday: () => Promise.resolve({ bytes: 0, rows: 0 }),
      addToday: () => Promise.resolve(),
      addUnzipped: () => Promise.resolve(0),
    },
  });
const app = buildApp();

async function newUser() {
  const { id } = await prisma.user.create({
    data: { email: `${randomUUID()}@${runId}.test`, passwordHash: 'not-used' },
  });
  return { id, authorization: `Bearer ${accessTokens.sign(id)}` };
}
type TestUser = Awaited<ReturnType<typeof newUser>>;

const share = (user: TestUser, sessionId: string, body: object = { days: 7 }) =>
  request(app)
    .post(`/api/sessions/${sessionId}/share`)
    .set('Authorization', user.authorization)
    .send(body);
const stop = (user: TestUser, sessionId: string) =>
  request(app).delete(`/api/sessions/${sessionId}/share`).set('Authorization', user.authorization);
const open = (token: string, path = '', to = app) =>
  request(to).get(`/api/shared${path}`).set('Authorization', `Share ${token}`);

/** A project with an owner, a member and one real recording, and a stranger. */
async function setUp() {
  const [owner, member, stranger] = await Promise.all([newUser(), newUser(), newUser()]);
  const { id, publicKey } = await prisma.project.create({
    data: {
      name: runId,
      publicKey: `pk_${randomUUID()}`,
      allowedOrigins: [website],
      members: {
        create: [
          { userId: owner.id, role: 'owner' },
          { userId: member.id, role: 'member' },
        ],
      },
    },
  });
  const record = async () => {
    const batch: IngestBatch = {
      sessionId: randomUUID(),
      seq: 0,
      url: `${website}/cart`,
      events: [{ type: 4, timestamp: 1766000000000, data: { href: website } }],
      errors: [],
      network: [],
    };
    const reply = await request(app)
      .post('/ingest/v1/batch')
      .query({ key: publicKey })
      .set({ Origin: website, 'Content-Type': 'text/plain' })
      .send(JSON.stringify(batch));
    expect(reply.status).toBe(202);
    return batch;
  };
  return { owner, member, stranger, projectId: id, record, batch: await record() };
}

/** Creates a link and returns its secret. */
async function newToken(user: TestUser, sessionId: string, days = 7): Promise<string> {
  const reply = await share(user, sessionId, { days });
  expect(reply.status).toBe(201);
  return newShareSchema.parse(reply.body).token;
}

beforeAll(() => storage.prepareBucket(env.WEB_ORIGIN, 16));
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(async () => {
  const inTest = { project: { name: runId } };
  const chunks = await prisma.chunk.findMany({ where: { session: inTest } });
  await Promise.all(chunks.map(({ s3Key }) => storage.remove(s3Key)));
  await prisma.session.deleteMany({ where: inTest });
  await prisma.project.deleteMany({ where: { name: runId } });
  await prisma.user.deleteMany({ where: { email: { endsWith: `@${runId}.test` } } });
  storage.close();
  await prisma.$disconnect();
});

test('a link opens the whole recording without an account, and shows nothing else', async () => {
  const { owner, projectId, batch } = await setUp();
  const token = await newToken(owner, batch.sessionId);

  const details = await open(token);
  expect(details.status).toBe(200);
  expect(details.headers['cache-control']).toBe('no-store');
  expect(Object.keys(details.body as object).sort()).toEqual(
    ['browser', 'expiresAt', 'lastSeenAt', 'startUrl', 'startedAt'].sort(),
  );
  const { startUrl, expiresAt } = sharedRecordingSchema.parse(details.body);
  expect(startUrl).toBe(`${website}/cart`);
  expect(Date.parse(expiresAt) - Date.now()).toBeCloseTo(7 * day, -4);

  const { chunks } = chunkListSchema.parse((await open(token, '/chunks')).body);
  const file = await (await fetch(chunks[0]!.url)).arrayBuffer();
  expect(JSON.parse(gunzipSync(file).toString())).toEqual(batch);

  // The link is no login: every other route refuses it, in both forms.
  for (const path of [
    `/projects/${projectId}`,
    `/projects/${projectId}/sessions`,
    `/projects/${projectId}/errors`,
    `/sessions/${batch.sessionId}`,
    `/sessions/${batch.sessionId}/chunks`,
  ]) {
    for (const scheme of ['Share', 'Bearer']) {
      const reply = await request(app)
        .get(`/api${path}`)
        .set('Authorization', `${scheme} ${token}`);
      expect(reply.status).toBe(401);
    }
  }
});

test('T12: expired, stopped, replaced and made-up links all get the same refusal', async () => {
  const { owner, record, batch } = await setUp();
  const [stopped, replaced] = await Promise.all([record(), record()]);
  const expiredToken = await newToken(owner, batch.sessionId, 1);
  const stoppedToken = await newToken(owner, stopped.sessionId);
  const replacedToken = await newToken(owner, replaced.sessionId);
  for (const token of [expiredToken, stoppedToken, replacedToken]) {
    expect((await open(token)).status).toBe(200);
  }

  await prisma.share.update({
    where: { sessionId: batch.sessionId },
    data: { expiresAt: new Date(Date.now() - 1) },
  });
  expect((await stop(owner, stopped.sessionId)).status).toBe(204);
  const newest = await newToken(owner, replaced.sessionId);
  expect((await open(newest)).status).toBe(200);

  const { tokenHash } = await prisma.share.findUniqueOrThrow({
    where: { sessionId: replaced.sessionId },
  });
  for (const token of [
    expiredToken,
    stoppedToken,
    replacedToken,
    'x'.repeat(43),
    '',
    '%00',
    newest.slice(0, -1),
    // A stolen database contains these two, and neither opens anything.
    tokenHash,
    replaced.sessionId,
  ]) {
    for (const path of ['', '/chunks']) {
      const reply = await open(token, path);
      expect([reply.status, reply.body]).toEqual([
        404,
        { error: 'This link no longer works', code: 'not_found' },
      ]);
    }
  }
  expect((await request(app).get('/api/shared')).status).toBe(404);
  // A user's own login is not a link either.
  expect(
    (await request(app).get('/api/shared').set('Authorization', owner.authorization)).status,
  ).toBe(404);
});

test('members can create and stop links, and strangers cannot', async () => {
  const { owner, member, stranger, batch } = await setUp();
  const id = batch.sessionId;
  const token = await newToken(member, id);

  const refused = await share(stranger, id);
  const missing = await share(stranger, randomUUID());
  expect(refused.status).toBe(404);
  expect(refused.body).toEqual(missing.body);
  expect((await stop(stranger, id)).status).toBe(404);
  expect((await share(stranger, 'not-an-id')).status).toBe(404);
  expect((await request(app).post(`/api/sessions/${id}/share`).send({ days: 7 })).status).toBe(401);
  expect((await request(app).delete(`/api/sessions/${id}/share`)).status).toBe(401);
  expect((await open(token)).status).toBe(200);

  // Every member may stop it, also a link that someone else created. Stopping twice is fine.
  expect((await stop(owner, id)).status).toBe(204);
  expect((await stop(owner, id)).status).toBe(204);
  expect((await open(token)).status).toBe(404);
});

test('members see whether a recording is shared, but never the secret again', async () => {
  const { owner, batch } = await setUp();
  const read = async () => {
    const reply = await request(app)
      .get(`/api/sessions/${batch.sessionId}`)
      .set('Authorization', owner.authorization);
    return { share: sessionDetailSchema.parse(reply.body).share, text: reply.text };
  };
  expect((await read()).share).toBeNull();
  const token = await newToken(owner, batch.sessionId);
  const shared = await read();
  expect(Date.parse(shared.share!.expiresAt)).toBeGreaterThan(Date.now());
  expect(shared.text).not.toContain(token);

  await prisma.share.update({
    where: { sessionId: batch.sessionId },
    data: { expiresAt: new Date(Date.now() - 1) },
  });
  expect((await read()).share).toBeNull();
});

test('the links of someone who leaves the project stop, and other links stay', async () => {
  const { owner, member, projectId, record, batch } = await setUp();
  const other = await record();
  const theirs = await newToken(member, batch.sessionId);
  const mine = await newToken(owner, other.sessionId);
  const removed = await request(app)
    .delete(`/api/projects/${projectId}/members/${member.id}`)
    .set('Authorization', owner.authorization);
  expect(removed.status).toBe(204);
  expect((await open(theirs)).status).toBe(404);
  expect((await open(mine)).status).toBe(200);
});

test('the secret is neither saved nor logged', async () => {
  const output = ['log', 'info', 'warn', 'error'] as const;
  const spies = output.map((name) => vi.spyOn(console, name).mockImplementation(() => {}));
  const { owner, batch } = await setUp();
  const token = await newToken(owner, batch.sessionId);
  const row = await prisma.share.findUniqueOrThrow({ where: { sessionId: batch.sessionId } });
  expect(JSON.stringify(row)).not.toContain(token);

  const failing = prisma.$extends({
    query: { share: { findUnique: () => Promise.reject(new Error('connection lost')) } },
  }) as unknown as PrismaClient;
  expect((await open(token, '', buildApp(failing))).status).toBe(500);
  const logged = JSON.stringify(spies.flatMap((spy) => spy.mock.calls));
  expect(logged).toContain('connection lost');
  expect(logged).not.toContain(token);
});

test('only the offered periods are accepted', async () => {
  const { owner, batch } = await setUp();
  for (const body of [{}, { days: 0 }, { days: 365 }, { days: '7' }, { days: 7, token: 'mine' }]) {
    expect((await share(owner, batch.sessionId, body)).status).toBe(400);
  }
  expect(await prisma.share.count({ where: { sessionId: batch.sessionId } })).toBe(0);
});

test('two people creating a link at the same moment leave one that works', async () => {
  const { owner, member, batch } = await setUp();
  const tokens = await Promise.all(
    [owner, member, owner, member].map((user) => newToken(user, batch.sessionId)),
  );
  const replies = await Promise.all(tokens.map((token) => open(token)));
  expect(replies.filter(({ status }) => status === 200)).toHaveLength(1);
});

test('trying many links is stopped by a limit', async () => {
  const limited = buildApp();
  const statuses: number[] = [];
  for (let i = 0; i < 301; i++) statuses.push((await open('x'.repeat(43), '', limited)).status);
  expect(statuses.slice(0, 300).every((status) => status === 404)).toBe(true);
  expect(statuses[300]).toBe(429);
});

test('a link ends with its recording: by its age, or when someone deletes it or the project', async () => {
  const { owner, projectId, record, batch } = await setUp();
  const other = await record();
  await prisma.session.update({
    where: { id: batch.sessionId },
    data: { startedAt: new Date(Date.now() - 10 * day) },
  });
  const reply = newShareSchema.parse((await share(owner, batch.sessionId, { days: 14 })).body);
  // Recordings are kept for 14 days, so 4 are left.
  expect(Date.parse(reply.expiresAt) - Date.now()).toBeCloseTo(4 * day, -4);

  const second = await newToken(owner, other.sessionId);
  const remove = (path: string) =>
    request(app).delete(`/api${path}`).set('Authorization', owner.authorization);
  expect((await remove(`/sessions/${batch.sessionId}`)).status).toBe(204);
  expect((await open(reply.token)).status).toBe(404);
  expect((await open(second)).status).toBe(200);
  expect((await remove(`/projects/${projectId}`)).status).toBe(204);
  expect((await open(second)).status).toBe(404);
});

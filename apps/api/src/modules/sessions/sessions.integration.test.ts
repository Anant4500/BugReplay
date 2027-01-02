import { randomUUID } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { createPrismaClient, type PrismaClient } from '@bugreplay/db';
import {
  chunkListSchema,
  sessionDetailSchema,
  sessionListSchema,
  type DeletionJob,
  type ErrorResponse,
  type IngestBatch,
} from '@bugreplay/shared';
import { chunkKey, createStorage, recordingPrefix, type ChunkStorage } from '@bugreplay/storage';
import { MemoryStore } from 'express-rate-limit';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import { createApp } from '../../app.ts';
import { loadApiEnv } from '../../env.ts';
import { createAccessTokens } from '../auth/access-token.ts';
import {
  ERRORS_PER_STRIP,
  PARTS_PER_STRIP,
  readStripRows,
  SECONDS_PER_STRIP,
} from './load-strips.ts';
import { CHUNKS_PER_PAGE } from './recording-reader.ts';
import { SESSIONS_PER_PAGE } from './sessions.service.ts';

const env = loadApiEnv();
const prisma = createPrismaClient(env.DATABASE_URL);
const storage = createStorage(env);
const accessTokens = createAccessTokens(env.JWT_ACCESS_SECRET);
const runId = randomUUID();
const website = 'https://shop.test';
const up = () => Promise.resolve();

const deletions: DeletionJob[] = [];
const queuedErrors: string[] = [];

function buildApp(options: { prisma?: PrismaClient; storage?: ChunkStorage } = {}) {
  return createApp({
    webOrigin: env.WEB_ORIGIN,
    jwtSecret: env.JWT_ACCESS_SECRET,
    prisma,
    storage,
    queueErrors: ({ sessionId }) => Promise.resolve(void queuedErrors.push(sessionId)),
    queueDeletion: (job) => Promise.resolve(void deletions.push(job)),
    queuePasswordEmail: () => Promise.resolve(),
    bcryptCost: 4,
    healthChecks: { database: up, redis: up, storage: up },
    limiterStore: () => new MemoryStore(),
    ingestUsage: {
      getToday: () => Promise.resolve({ bytes: 0, rows: 0 }),
      addToday: () => Promise.resolve(),
      addUnzipped: () => Promise.resolve(0),
    },
    ...options,
  });
}
const app = buildApp();

async function newUser() {
  const { id } = await prisma.user.create({
    data: { email: `${randomUUID()}@${runId}.test`, passwordHash: 'not-used' },
  });
  const authorization = `Bearer ${accessTokens.sign(id)}`;
  return {
    id,
    get: (path: string, query: object = {}) =>
      request(app).get(`/api${path}`).query(query).set('Authorization', authorization),
    remove: (path: string) =>
      request(app).delete(`/api${path}`).set('Authorization', authorization),
  };
}
type TestUser = Awaited<ReturnType<typeof newUser>>;

/** An owner and a stranger, and a project that belongs to the owner. */
async function setUp() {
  const [owner, stranger] = await Promise.all([newUser(), newUser()]);
  const project = await prisma.project.create({
    data: {
      name: runId,
      publicKey: `pk_${randomUUID()}`,
      allowedOrigins: [website],
      members: { create: { userId: owner.id, role: 'owner' } },
    },
    select: { id: true, publicKey: true },
  });
  return { owner, stranger, ...project };
}

function makeBatch(changes: Partial<IngestBatch> = {}): IngestBatch {
  return {
    sessionId: randomUUID(),
    seq: 0,
    url: `${website}/`,
    events: [{ type: 4, timestamp: 1766000000000, data: { href: website, text: 'héllo 🔒' } }],
    errors: [],
    network: [],
    ...changes,
  };
}

function send(key: string, batch: IngestBatch, options: { to?: typeof app; gzip?: boolean } = {}) {
  const { to = app, gzip = true } = options;
  const json = Buffer.from(JSON.stringify(batch));
  return request(to)
    .post('/ingest/v1/batch')
    .query({ key, ...(gzip && { gzip: '1' }) })
    .set({ Origin: website, 'Content-Type': 'text/plain' })
    .set('User-Agent', 'Mozilla/5.0 (Windows NT 10.0) Chrome/140.0.0.0 Safari/537.36')
    .send(gzip ? gzipSync(json) : json);
}

async function listChunks(user: TestUser, sessionId: string, query: object = {}) {
  const reply = await user.get(`/sessions/${sessionId}/chunks`, query);
  expect(reply.status).toBe(200);
  return chunkListSchema.parse(reply.body);
}

async function listSessions(user: TestUser, projectId: string, query: object = {}) {
  const reply = await user.get(`/projects/${projectId}/sessions`, query);
  expect(reply.status).toBe(200);
  return sessionListSchema.parse(reply.body);
}

async function download(url: string): Promise<unknown> {
  const response = await fetch(url, { headers: { Origin: env.WEB_ORIGIN } });
  expect(response.status).toBe(200);
  return JSON.parse(gunzipSync(await response.arrayBuffer()).toString());
}

beforeAll(() => storage.prepareBucket(env.WEB_ORIGIN, 16));
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(async () => {
  const inTest = { project: { name: runId } };
  const chunks = await prisma.chunk.findMany({
    where: { session: inTest, bytes: { gt: 1 } },
    select: { s3Key: true },
  });
  await Promise.all(chunks.map(({ s3Key }) => storage.remove(s3Key)));
  await prisma.session.deleteMany({ where: inTest });
  await prisma.project.deleteMany({ where: { name: runId } });
  await prisma.user.deleteMany({ where: { email: { endsWith: `@${runId}.test` } } });
  storage.close();
  await prisma.$disconnect();
});

test('a batch is saved, listed and downloaded exactly as it was sent', async () => {
  const { owner, id, publicKey } = await setUp();
  const compressed = makeBatch({ url: `${website}/cart` });
  const plain = makeBatch({ sessionId: compressed.sessionId, seq: 1 });
  expect((await send(publicKey, compressed)).status).toBe(202);
  expect((await send(publicKey, plain, { gzip: false })).status).toBe(202);

  const { sessions, nextCursor } = await listSessions(owner, id);
  expect(nextCursor).toBeNull();
  expect(sessions).toEqual([
    {
      id: compressed.sessionId,
      startUrl: `${website}/cart`,
      browser: 'Chrome on Windows',
      strip: { bars: [0], errors: [] },
      startedAt: expect.any(String) as string,
      lastSeenAt: expect.any(String) as string,
    },
  ]);
  expect(Math.abs(Date.now() - Date.parse(sessions[0]!.startedAt))).toBeLessThan(10_000);

  const details = await owner.get(`/sessions/${compressed.sessionId}`);
  const summary: Partial<(typeof sessions)[number]> = { ...sessions[0] };
  delete summary.strip;
  expect(sessionDetailSchema.parse(details.body)).toEqual({
    ...summary,
    projectId: id,
    share: null,
    canDelete: true,
    keptUntil: new Date(Date.parse(sessions[0]!.startedAt) + 14 * 24 * 60 * 60_000).toISOString(),
  });

  const { chunks, nextAfter } = await listChunks(owner, compressed.sessionId);
  expect(nextAfter).toBeNull();
  expect(await Promise.all(chunks.map(({ url }) => download(url)))).toEqual([compressed, plain]);
});

test('T03: a batch sent twice, also at the same moment, is stored once', async () => {
  const { owner, publicKey } = await setUp();
  const batch = makeBatch();
  const replies = await Promise.all(Array.from({ length: 8 }, () => send(publicKey, batch)));
  expect(replies.map((reply) => reply.status)).toEqual(Array(8).fill(202));
  expect((await send(publicKey, batch)).status).toBe(202);

  const { chunks } = await listChunks(owner, batch.sessionId);
  expect(chunks).toHaveLength(1);
  expect(await download(chunks[0]!.url)).toEqual(batch);
});

test('a saved batch cannot be replaced', async () => {
  const { owner, publicKey } = await setUp();
  const batch = makeBatch();
  await send(publicKey, batch);
  const changed = { ...batch, url: `${website}/changed` };
  expect((await send(publicKey, changed)).status).toBe(202);
  const { chunks } = await listChunks(owner, batch.sessionId);
  expect(await download(chunks[0]!.url)).toEqual(batch);
});

test('many batches of one new session at the same moment are all saved, in order', async () => {
  const { owner, id, publicKey } = await setUp();
  const { sessionId } = makeBatch();
  const order = [5, 3, 0, 11, 7, 1, 9, 2, 10, 4, 8, 6];
  const replies = await Promise.all(
    order.map((seq) => send(publicKey, makeBatch({ sessionId, seq, url: `${website}/${seq}` }))),
  );
  expect(replies.map((reply) => reply.status)).toEqual(Array(12).fill(202));

  const { chunks } = await listChunks(owner, sessionId);
  expect(chunks.map(({ seq }) => seq)).toEqual(order.toSorted((a, b) => a - b));
  // Whatever arrived first, the start page comes from batch 0.
  expect((await listSessions(owner, id)).sessions).toMatchObject([{ startUrl: `${website}/0` }]);
});

test('another project can neither add to a session nor read it', async () => {
  const [first, second] = await Promise.all([setUp(), setUp()]);
  const batch = makeBatch();
  await send(first.publicKey, batch);
  const intruder = await send(second.publicKey, { ...batch, seq: 1 });
  expect(intruder.status).toBe(409);
  expect((intruder.body as ErrorResponse).code).toBe('session_taken');
  expect((await listChunks(first.owner, batch.sessionId)).chunks).toHaveLength(1);
  expect((await second.owner.get(`/sessions/${batch.sessionId}/chunks`)).status).toBe(404);
  expect((await listSessions(second.owner, second.id)).sessions).toEqual([]);
});

test('two projects using one new session id at the same moment never mix', async () => {
  const [first, second] = await Promise.all([setUp(), setUp()]);
  for (let round = 0; round < 5; round++) {
    const batch = makeBatch();
    const replies = await Promise.all([
      send(first.publicKey, batch),
      send(second.publicKey, batch),
    ]);
    expect(replies.map((reply) => reply.status).sort()).toEqual([202, 409]);
    expect(await prisma.chunk.count({ where: { sessionId: batch.sessionId } })).toBe(1);
  }
});

test('T10: a stranger gets the same 404 as for a recording that does not exist', async () => {
  const { stranger, id, publicKey } = await setUp();
  const { sessionId } = makeBatch();
  await send(publicKey, makeBatch({ sessionId }));

  for (const path of ['', '/chunks']) {
    const real = await stranger.get(`/sessions/${sessionId}${path}`);
    const missing = await stranger.get(`/sessions/${randomUUID()}${path}`);
    const malformed = await stranger.get(`/sessions/not-an-id${path}`);
    expect(real.status).toBe(404);
    expect([missing.status, missing.body]).toEqual([404, real.body]);
    expect([malformed.status, malformed.body]).toEqual([404, real.body]);
    expect((await request(app).get(`/api/sessions/${sessionId}${path}`)).status).toBe(401);
  }
  expect((await stranger.get(`/projects/${id}/sessions`)).status).toBe(404);

  expect((await request(app).get(`/api/projects/${id}/sessions`)).status).toBe(401);
});

test('a removed member loses the recordings at once', async () => {
  const { stranger: member, id, publicKey } = await setUp();
  const batch = makeBatch();
  await send(publicKey, batch);
  await prisma.member.create({ data: { projectId: id, userId: member.id, role: 'member' } });
  expect((await listChunks(member, batch.sessionId)).chunks).toHaveLength(1);
  await prisma.member.delete({ where: { projectId_userId: { projectId: id, userId: member.id } } });
  expect((await member.get(`/sessions/${batch.sessionId}/chunks`)).status).toBe(404);
});

test('T13: when S3 is down, nothing is listed and trying again works', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const { owner, id, publicKey } = await setUp();
  const batch = makeBatch();
  const offline = createStorage({ ...env, S3_ENDPOINT: 'http://localhost:1' });
  const started = performance.now();
  const reply = await send(publicKey, batch, { to: buildApp({ storage: offline }) });
  offline.close();
  expect(reply.status).toBe(500);
  expect(performance.now() - started).toBeLessThan(5000);
  expect((await listSessions(owner, id)).sessions).toEqual([]);

  expect((await send(publicKey, batch)).status).toBe(202);
  expect((await listChunks(owner, batch.sessionId)).chunks).toHaveLength(1);
});

test('when the database fails after the upload, trying again repairs it', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const { owner, publicKey } = await setUp();
  const batch = makeBatch();
  const failing = prisma.$extends({
    query: { chunk: { createMany: () => Promise.reject(new Error('connection lost')) } },
  }) as unknown as PrismaClient;
  expect((await send(publicKey, batch, { to: buildApp({ prisma: failing }) })).status).toBe(500);
  // Neither half of the change is visible.
  expect(await prisma.session.count({ where: { id: batch.sessionId } })).toBe(0);

  // The retry may be packed differently, and the saved size must describe the file in S3.
  expect((await send(publicKey, batch, { gzip: false })).status).toBe(202);
  const { chunks } = await listChunks(owner, batch.sessionId);
  expect(await download(chunks[0]!.url)).toEqual(batch);
  const file = await (await fetch(chunks[0]!.url)).arrayBuffer();
  expect(chunks[0]!.bytes).toBe(file.byteLength);
});

test('pages of the list never skip or repeat a recording, even while new ones arrive', async () => {
  const { owner, id } = await setUp();
  // Many share the same millisecond, so the time alone cannot order them.
  const times = [1000, 2000, 3000].map((ms) => new Date(Date.now() - 60_000 - ms));
  const add = (startedAt: Date) => ({
    id: randomUUID(),
    projectId: id,
    startedAt,
    startUrl: website,
    browser: 'x',
  });
  const rows = Array.from({ length: SESSIONS_PER_PAGE * 2 + 5 }, (_, i) => add(times[i % 3]!));
  await prisma.session.createMany({ data: rows });

  const seen: string[] = [];
  let cursor: string | null = null;
  do {
    const page = await listSessions(owner, id, cursor === null ? {} : { cursor });
    seen.push(...page.sessions.map((session) => session.id));
    cursor = page.nextCursor;
    await prisma.session.create({ data: add(new Date()) });
  } while (cursor !== null);
  expect(seen).toHaveLength(rows.length);
  expect(new Set(seen)).toEqual(new Set(rows.map((row) => row.id)));
});

test('the list is filtered by date and by any text in the address', async () => {
  const { owner, id } = await setUp();
  const day = 24 * 60 * 60_000;
  const add = (startUrl: string, daysAgo: number) =>
    prisma.session.create({
      data: {
        id: randomUUID(),
        projectId: id,
        startUrl,
        browser: 'x',
        startedAt: new Date(Date.now() - daysAgo * day),
      },
    });
  await add(`${website}/Cart_1`, 0);
  await add(`${website}/cartX1`, 3);
  await add(`${website}/100%`, 10);
  const urls = async (query: object) =>
    (await listSessions(owner, id, query)).sessions.map(({ startUrl }) =>
      startUrl.slice(website.length + 1),
    );

  expect(await urls({ from: new Date(Date.now() - 7 * day).toISOString() })).toEqual([
    'Cart_1',
    'cartX1',
  ]);
  expect(await urls({ search: 'cart' })).toEqual(['Cart_1', 'cartX1']);
  // "_" and "%" are normal characters here, not wildcards.
  expect(await urls({ search: 'cart_' })).toEqual(['Cart_1']);
  expect(await urls({ search: '%' })).toEqual(['100%']);
  expect(await urls({ search: '\\' })).toEqual([]);
});

test('long recordings are delivered in parts', async () => {
  const { owner, id } = await setUp();
  const sessionId = randomUUID();
  await prisma.session.create({
    data: { id: sessionId, projectId: id, startUrl: website, browser: 'x' },
  });
  const total = CHUNKS_PER_PAGE + 3;
  await prisma.chunk.createMany({
    data: Array.from({ length: total }, (_, seq) => ({
      sessionId,
      seq,
      s3Key: `x/${seq}`,
      bytes: 1,
    })),
  });
  const first = await listChunks(owner, sessionId);
  expect([first.chunks.length, first.nextAfter]).toEqual([CHUNKS_PER_PAGE, CHUNKS_PER_PAGE - 1]);
  const second = await listChunks(owner, sessionId, { after: first.nextAfter });
  expect(second.chunks.map(({ seq }) => seq)).toEqual([200, 201, 202]);
  expect(second.nextAfter).toBeNull();
});

test('strange input is refused or stored safely, never a server error', async () => {
  const { owner, id, publicKey } = await setUp();
  for (const query of [
    { cursor: 'nonsense' },
    { cursor: Buffer.from('["2026-01-01T00:00:00Z","x"]').toString('base64url') },
    { from: 'yesterday' },
    { search: 'a\0b' },
    { search: ['a', 'b'] },
  ]) {
    expect((await owner.get(`/projects/${id}/sessions`, query)).status).toBe(400);
  }
  const zeroByte = makeBatch({ url: `${website}/\0` });
  expect((await send(publicKey, zeroByte)).status).toBe(202);
  expect((await owner.get(`/sessions/${zeroByte.sessionId}/chunks`, { after: -5 })).status).toBe(
    400,
  );
  expect((await send(publicKey, makeBatch({ seq: 5000 }))).status).toBe(400);
});

test('a deleted recording disappears at once, and late batches do not bring it back', async () => {
  const { owner, id, publicKey } = await setUp();
  const error = { type: 'TypeError', message: 'x', stack: '', at: 1 };
  const batch = makeBatch({ errors: [error] });
  const kept = makeBatch();
  await send(publicKey, batch);
  await send(publicKey, kept);
  const { chunks } = await listChunks(owner, batch.sessionId);

  expect((await owner.remove(`/sessions/${batch.sessionId}`)).status).toBe(204);
  expect(deletions).toContainEqual({ kind: 'recording', id: batch.sessionId });
  for (const path of ['', '/chunks']) {
    expect((await owner.get(`/sessions/${batch.sessionId}${path}`)).status).toBe(404);
  }
  expect((await listSessions(owner, id)).sessions).toMatchObject([{ id: kept.sessionId }]);
  expect((await owner.remove(`/sessions/${batch.sessionId}`)).status).toBe(404);

  // The visitor's page is still open. The SDK gets its usual answer and stays quiet.
  queuedErrors.length = 0;
  const upload = vi.spyOn(storage, 'putOnce');
  for (const late of [batch, { ...batch, seq: 1 }]) {
    expect((await send(publicKey, late)).status).toBe(202);
  }
  expect(upload).not.toHaveBeenCalled();
  expect(queuedErrors).toEqual([]);
  expect(await prisma.chunk.count({ where: { sessionId: batch.sessionId } })).toBe(chunks.length);
  expect((await listSessions(owner, id)).sessions).toHaveLength(1);
});

test('a batch that arrives while its recording is being deleted is not saved', async () => {
  const { owner, publicKey } = await setUp();
  const batch = makeBatch();
  await send(publicKey, batch);
  // Deleted after the first check, during the upload.
  const slow: ChunkStorage = {
    ...storage,
    putOnce: async (...args) => {
      const bytes = await storage.putOnce(...args);
      await owner.remove(`/sessions/${batch.sessionId}`);
      return bytes;
    },
  };
  const late = { ...batch, seq: 1 };
  expect((await send(publicKey, late, { to: buildApp({ storage: slow }) })).status).toBe(202);
  expect(await prisma.chunk.count({ where: { sessionId: batch.sessionId } })).toBe(1);
  await storage.remove(
    chunkKey(
      (await prisma.session.findUniqueOrThrow({ where: { id: batch.sessionId } })).projectId,
      batch.sessionId,
      1,
    ),
  );
});

test('only the owner can delete a recording', async () => {
  const { owner, stranger: member, id, publicKey } = await setUp();
  const { sessionId } = makeBatch();
  await send(publicKey, makeBatch({ sessionId }));
  const path = `/sessions/${sessionId}`;
  const outsider = await newUser();
  await prisma.member.create({ data: { projectId: id, userId: member.id, role: 'member' } });

  expect((await outsider.remove(path)).status).toBe(404);
  expect((await outsider.remove('/sessions/not-an-id')).status).toBe(404);
  expect((await request(app).delete(`/api${path}`)).status).toBe(401);
  expect((await member.remove(path)).status).toBe(403);
  expect(sessionDetailSchema.parse((await member.get(path)).body).canDelete).toBe(false);
  expect((await owner.get(path)).status).toBe(200);
});

test('a deleted project takes its recordings along and refuses new ones', async () => {
  const { owner, id, publicKey } = await setUp();
  const batch = makeBatch();
  await send(publicKey, batch);
  expect((await owner.remove(`/projects/${id}`)).status).toBe(204);
  expect(deletions).toContainEqual({ kind: 'project', id });
  expect((await owner.get(`/sessions/${batch.sessionId}`)).status).toBe(404);
  expect((await owner.get(`/projects/${id}/sessions`)).status).toBe(404);
  // This answer makes the SDK stop.
  expect((await send(publicKey, { ...batch, seq: 1 })).status).toBe(401);
});

test('the list shows how busy a visit was and where it broke, without reading the files', async () => {
  const { owner, id, publicKey } = await setUp();
  const start = 1766000000000;
  const click = (ms: number) => ({ type: 3, timestamp: start + ms, data: { source: 2, type: 2 } });
  const first = makeBatch({
    events: [
      { type: 4, timestamp: start, data: {} },
      click(500),
      click(600),
      click(700),
      click(800),
    ],
  });
  // Arrives first, like a batch that was faster.
  await send(publicKey, { ...first, seq: 1, events: [click(3000)] });
  await send(publicKey, first);
  const group = await prisma.errorGroup.create({
    data: {
      projectId: id,
      fingerprint: 'x',
      type: 'TypeError',
      message: 'x',
      stack: '',
      firstSeenAt: new Date(),
      lastSeenAt: new Date(),
      events: {
        create: {
          sessionId: first.sessionId,
          seq: 1,
          position: 0,
          occurredAt: new Date(start + 3100),
          receivedAt: new Date(),
        },
      },
    },
  });
  const { sessions } = await listSessions(owner, id);
  expect(sessions[0]!.strip).toEqual({ bars: [100, 0, 0, 50], errors: [3] });
  await prisma.errorGroup.delete({ where: { id: group.id } });
});

test('an id in capital letters means the same recording, and its files can be deleted', async () => {
  const { owner, id, publicKey } = await setUp();
  const batch = makeBatch();
  const sessionId = batch.sessionId.toUpperCase();
  expect((await send(publicKey, { ...batch, sessionId })).status).toBe(202);

  const { chunks } = await listChunks(owner, batch.sessionId);
  expect(await download(chunks[0]!.url)).toMatchObject({ url: batch.url });
  // The worker deletes what it finds under this name.
  const files: string[] = [];
  for await (const group of storage.listFiles(recordingPrefix(id, sessionId))) {
    files.push(...group.map(({ key }) => key));
  }
  expect(files).toEqual([chunkKey(id, batch.sessionId, 0)]);
});

test('a made-up visit with far too many parts cannot fill the memory of the list', async () => {
  const { owner, id } = await setUp();
  const { sessionId } = makeBatch();
  await prisma.session.create({
    data: { id: sessionId, projectId: id, startUrl: website, browser: 'x' },
  });
  await prisma.$executeRaw`
    INSERT INTO chunks (session_id, seq, s3_key, bytes, started_at, activity)
    SELECT ${sessionId}::uuid, n, 'x', 1, now() + n * interval '1 second', '{1}'
    FROM generate_series(0, 4999) AS n`;
  const group = await prisma.errorGroup.create({
    data: {
      ...{ projectId: id, fingerprint: 'x', type: 'x', message: 'x', stack: '' },
      ...{ firstSeenAt: new Date(), lastSeenAt: new Date() },
    },
  });
  await prisma.$executeRaw`
    INSERT INTO error_events (session_id, seq, position, group_id, occurred_at, received_at)
    SELECT ${sessionId}::uuid, n, 0, ${group.id}::uuid, now(), now()
    FROM generate_series(0, 4999) AS n`;

  const { sessions } = await listSessions(owner, id);
  expect(sessions[0]!.strip?.bars).toHaveLength(60);
  // What the database sends, and not only what is left of it in the end.
  const { parts, errors } = await readStripRows(prisma, [sessionId]);
  expect([parts.length, errors.length]).toEqual([PARTS_PER_STRIP, ERRORS_PER_STRIP]);

  // Parts that claim to be very long are limited by their total length.
  await prisma.$executeRaw`
    UPDATE chunks SET activity = array_fill(1, ARRAY[120]) WHERE session_id = ${sessionId}::uuid`;
  const long = await readStripRows(prisma, [sessionId]);
  const seconds = long.parts.reduce((sum, { activity }) => sum + activity.length, 0);
  expect(seconds).toBe(SECONDS_PER_STRIP);
});

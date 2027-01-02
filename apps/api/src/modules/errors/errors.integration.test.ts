import { randomUUID } from 'node:crypto';
import { createPrismaClient } from '@bugreplay/db';
import { errorDetailSchema, errorListSchema } from '@bugreplay/shared';
import type { ChunkStorage } from '@bugreplay/storage';
import { MemoryStore } from 'express-rate-limit';
import request from 'supertest';
import { afterAll, expect, test } from 'vitest';
import { createApp } from '../../app.ts';
import { loadApiEnv } from '../../env.ts';
import { createAccessTokens } from '../auth/access-token.ts';
import type { IngestUsage } from '../ingest/ingest-usage.ts';
import { ERRORS_PER_PAGE } from './errors.service.ts';

const env = loadApiEnv();
const prisma = createPrismaClient(env.DATABASE_URL);
const accessTokens = createAccessTokens(env.JWT_ACCESS_SECRET);
const runId = randomUUID();
const up = () => Promise.resolve();

const app = createApp({
  webOrigin: env.WEB_ORIGIN,
  jwtSecret: env.JWT_ACCESS_SECRET,
  prisma,
  bcryptCost: 4,
  healthChecks: { database: up, redis: up, storage: up },
  limiterStore: () => new MemoryStore(),
  // These tests never send recordings.
  ingestUsage: {} as IngestUsage,
  storage: {} as ChunkStorage,
  queueErrors: () => Promise.reject(new Error('not used')),
  queueDeletion: () => Promise.resolve(),
  queuePasswordEmail: () => Promise.resolve(),
});

async function newUser() {
  const { id } = await prisma.user.create({
    data: { email: `${randomUUID()}@${runId}.test`, passwordHash: 'not-used' },
  });
  const authorization = `Bearer ${accessTokens.sign(id)}`;
  return {
    id,
    get: (path: string, query: object = {}) =>
      request(app).get(`/api${path}`).query(query).set('Authorization', authorization),
    patch: (path: string, body: object) =>
      request(app).patch(`/api${path}`).set('Authorization', authorization).send(body),
  };
}

async function setUp() {
  const [owner, member, stranger] = await Promise.all([newUser(), newUser(), newUser()]);
  const project = await prisma.project.create({
    data: {
      name: runId,
      publicKey: `pk_${randomUUID()}`,
      members: {
        create: [
          { userId: owner.id, role: 'owner' },
          { userId: member.id, role: 'member' },
        ],
      },
    },
  });
  return { owner, member, stranger, projectId: project.id };
}

const newGroup = (projectId: string, changes: object = {}) =>
  prisma.errorGroup.create({
    data: {
      projectId,
      fingerprint: randomUUID(),
      type: 'TypeError',
      message: 'x is undefined',
      stack: 'at pay',
      count: 3,
      firstSeenAt: new Date('2026-12-01T10:00:00Z'),
      lastSeenAt: new Date('2026-12-02T10:00:00Z'),
      ...changes,
    },
  });

afterAll(async () => {
  await prisma.session.deleteMany({ where: { project: { name: runId } } });
  await prisma.project.deleteMany({ where: { name: runId } });
  await prisma.user.deleteMany({ where: { email: { endsWith: `@${runId}.test` } } });
  await prisma.$disconnect();
});

test('an error shows its numbers and the latest visits, each one once', async () => {
  const { owner, projectId } = await setUp();
  const group = await newGroup(projectId);
  const sessions = await Promise.all(
    ['first', 'second'].map((name) =>
      prisma.session.create({
        data: { id: randomUUID(), projectId, startUrl: `https://shop.test/${name}`, browser: 'x' },
      }),
    ),
  );
  const event = (session: number, position: number, minute: number) => ({
    sessionId: sessions[session]!.id,
    seq: 0,
    position,
    groupId: group.id,
    occurredAt: new Date(Date.UTC(2020, 0, 1, 0, minute)),
    receivedAt: new Date(Date.UTC(2026, 0, 1, 0, minute)),
  });
  await prisma.errorEvent.createMany({ data: [event(0, 0, 1), event(0, 1, 5), event(1, 0, 3)] });

  const reply = await owner.get(`/errors/${group.id}`);
  expect(reply.status).toBe(200);
  expect(errorDetailSchema.parse(reply.body)).toMatchObject({
    id: group.id,
    projectId,
    type: 'TypeError',
    stack: 'at pay',
    count: 3,
    status: 'open',
    firstSeenAt: '2026-12-01T10:00:00.000Z',
    sessionCount: 2,
    sessions: [
      {
        sessionId: sessions[0]!.id,
        startUrl: 'https://shop.test/first',
        // The visitor's own clock, which was years behind.
        occurredAt: '2020-01-01T00:05:00.000Z',
      },
      { sessionId: sessions[1]!.id },
    ],
  });
});

test('the list has the latest first, can be filtered, and its pages fit together', async () => {
  const { owner, projectId } = await setUp();
  const time = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute));
  const total = ERRORS_PER_PAGE + 4;
  for (let i = 0; i < total; i++) {
    // Pairs share the same time, so the id must break the tie.
    await newGroup(projectId, { message: `${i}`, lastSeenAt: time(Math.floor(i / 2)) });
  }
  await newGroup(projectId, { message: 'fixed', status: 'resolved', lastSeenAt: time(59) });
  const list = async (query: object) =>
    errorListSchema.parse((await owner.get(`/projects/${projectId}/errors`, query)).body);

  const all = await list({});
  expect(all.errors[0]).toMatchObject({ message: 'fixed', status: 'resolved' });
  expect((await list({ status: 'resolved' })).errors).toHaveLength(1);
  expect((await list({ status: 'ignored' })).errors).toEqual([]);

  const first = await list({ status: 'open' });
  const second = await list({ status: 'open', cursor: first.nextCursor });
  expect([first.errors.length, second.errors.length]).toEqual([ERRORS_PER_PAGE, 4]);
  expect(second.nextCursor).toBeNull();
  const messages = [...first.errors, ...second.errors].map(({ message }) => message);
  expect(new Set(messages).size).toBe(total);
  expect(messages.at(-1)).toMatch(/^[01]$/);
});

test('every member can change the status', async () => {
  const { owner, member, projectId } = await setUp();
  const { id } = await newGroup(projectId);
  for (const [user, status] of [
    [member, 'resolved'],
    [owner, 'ignored'],
    [member, 'open'],
  ] as const) {
    const reply = await user.patch(`/errors/${id}`, { status });
    expect([reply.status, errorDetailSchema.parse(reply.body).status]).toEqual([200, status]);
  }
  for (const body of [{}, { status: 'gone' }, { status: 'open', count: 0 }]) {
    expect((await owner.patch(`/errors/${id}`, body)).status).toBe(400);
  }
});

test('T10: a stranger gets the same 404 as for an error that does not exist', async () => {
  const { stranger, owner, projectId } = await setUp();
  const { id } = await newGroup(projectId);
  const change = { status: 'resolved' };
  for (const request of [
    (target: string) => stranger.get(`/errors/${target}`),
    (target: string) => stranger.patch(`/errors/${target}`, change),
  ]) {
    const real = await request(id);
    expect(real.status).toBe(404);
    for (const target of [randomUUID(), 'not-an-id']) {
      const missing = await request(target);
      expect([missing.status, missing.body]).toEqual([404, real.body]);
    }
  }
  expect((await stranger.get(`/projects/${projectId}/errors`)).status).toBe(404);
  expect((await owner.get(`/errors/${id}`)).body).toMatchObject({ status: 'open' });
  for (const path of [`/errors/${id}`, `/projects/${projectId}/errors`]) {
    expect((await request(app).get(`/api${path}`)).status).toBe(401);
  }
  expect((await request(app).patch(`/api/errors/${id}`).send(change)).status).toBe(401);
});

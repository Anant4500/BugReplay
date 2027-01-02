import { randomUUID } from 'node:crypto';
import { createPrismaClient } from '@bugreplay/db';
import { newShareSchema } from '@bugreplay/shared';
import type { ChunkStorage } from '@bugreplay/storage';
import { MemoryStore } from 'express-rate-limit';
import request from 'supertest';
import { afterAll, expect, test } from 'vitest';
import { createApp } from '../../app.ts';
import { loadApiEnv } from '../../env.ts';
import type { IngestUsage } from '../ingest/ingest-usage.ts';
import { setUpDemo } from './setup-demo.ts';

const env = loadApiEnv();
const prisma = createPrismaClient(env.DATABASE_URL);
const runId = randomUUID();
const demoKey = `pk_demo_${runId}`;
const shopUrl = 'http://localhost:5180';
const up = () => Promise.resolve();

const buildApp = (demoProjectKey?: string) =>
  createApp({
    webOrigin: env.WEB_ORIGIN,
    jwtSecret: env.JWT_ACCESS_SECRET,
    prisma,
    storage: {} as ChunkStorage,
    queueErrors: () => Promise.resolve(),
    queueDeletion: () => Promise.resolve(),
    queuePasswordEmail: () => Promise.resolve(),
    bcryptCost: 4,
    healthChecks: { database: up, redis: up, storage: up },
    limiterStore: () => new MemoryStore(),
    ingestUsage: {} as IngestUsage,
    ...(demoProjectKey && { demoProjectKey }),
  });

const newUser = () =>
  prisma.user.create({
    data: { email: `${randomUUID()}@${runId}.test`, passwordHash: 'not-used' },
  });
const newSession = (projectId: string, deletedAt: Date | null = null) =>
  prisma.session.create({
    data: { id: randomUUID(), projectId, startUrl: `${shopUrl}/`, browser: 'x', deletedAt },
  });
const ask = (sessionId: unknown, to = buildApp(demoKey)) =>
  request(to).post('/api/demo/replay').send({ sessionId });

async function demoProject() {
  const owner = await newUser();
  await setUpDemo(prisma, { publicKey: demoKey, shopUrl, email: owner.email });
  const project = await prisma.project.findUniqueOrThrow({ where: { publicKey: demoKey } });
  return { owner, project };
}

afterAll(async () => {
  const member = { user: { email: { endsWith: `@${runId}.test` } } };
  const project = { members: { some: member } };
  await prisma.session.deleteMany({ where: { project } });
  await prisma.project.deleteMany({ where: project });
  await prisma.user.deleteMany({ where: member.user });
  await prisma.$disconnect();
});

test('a visitor exchanges the id of their visit for a link that works for one day', async () => {
  const { project } = await demoProject();
  const visit = await newSession(project.id);
  const reply = await ask(visit.id);
  expect(reply.status).toBe(201);
  expect(reply.headers['cache-control']).toBe('no-store');
  const { token, expiresAt } = newShareSchema.parse(reply.body);
  expect(Date.parse(expiresAt) - Date.now()).toBeCloseTo(24 * 60 * 60_000, -4);

  const shared = await request(buildApp(demoKey))
    .get('/api/shared')
    .set('Authorization', `Share ${token}`);
  expect(shared.body).toMatchObject({ startUrl: `${shopUrl}/` });
});

test('every other recording gets the same refusal as one that does not exist', async () => {
  const { project } = await demoProject();
  const other = await prisma.project.create({
    data: {
      name: 'Private',
      publicKey: `pk_${randomUUID()}`,
      members: { create: { userId: (await newUser()).id, role: 'owner' } },
    },
  });
  const refusal = [404, { error: 'Recording not found', code: 'not_found' }];
  for (const id of [
    randomUUID(),
    (await newSession(other.id)).id,
    (await newSession(project.id, new Date())).id,
  ]) {
    const reply = await ask(id);
    expect([reply.status, reply.body]).toEqual(refusal);
  }
  expect(await prisma.share.count({ where: { projectId: other.id } })).toBe(0);
  for (const wrong of ['not-an-id', 5, null, undefined]) {
    expect((await ask(wrong)).status).toBe(400);
  }
});

test('without a demo project in the settings, there is no such route', async () => {
  const { project } = await demoProject();
  const visit = await newSession(project.id);
  expect((await ask(visit.id, buildApp())).status).toBe(404);
  expect(await prisma.share.count({ where: { sessionId: visit.id } })).toBe(0);
});

test('one address cannot ask without end', async () => {
  const app = buildApp(demoKey);
  const statuses: number[] = [];
  for (let i = 0; i < 31; i++) statuses.push((await ask(randomUUID(), app)).status);
  expect(statuses.slice(0, 30).every((status) => status === 404)).toBe(true);
  expect(statuses[30]).toBe(429);
});

test('the setup can run again, for another person or another address of the shop', async () => {
  const { owner, project } = await demoProject();
  const second = await newUser();
  const moved = 'https://shop.example.com';
  await setUpDemo(prisma, { publicKey: demoKey, shopUrl: moved, email: second.email });
  const now = await prisma.project.findUniqueOrThrow({
    where: { id: project.id },
    include: { members: true },
  });
  expect(now.allowedOrigins).toEqual([moved]);
  const roles = new Map(now.members.map(({ userId, role }) => [userId, role]));
  // The first person of the first run stays the owner.
  expect([...roles.values()].filter((role) => role === 'owner')).toHaveLength(1);
  expect(roles.get(second.id)).toBe('member');
  expect(roles.has(owner.id)).toBe(true);

  await expect(
    setUpDemo(prisma, { publicKey: demoKey, shopUrl, email: 'nobody@example.test' }),
  ).rejects.toThrow('No account uses this email');
});

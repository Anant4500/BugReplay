import { randomUUID } from 'node:crypto';
import { createPrismaClient } from '@bugreplay/db';
import { overviewQuerySchema, overviewSchema } from '@bugreplay/shared';
import { afterAll, expect, test } from 'vitest';
import { loadApiEnv } from '../../env.ts';
import { createOverviewService } from './overview.service.ts';
import { createProjectAccess } from './project-access.ts';

const prisma = createPrismaClient(loadApiEnv().DATABASE_URL);
const service = createOverviewService(prisma, createProjectAccess(prisma));
const runId = randomUUID();
const hour = 60 * 60_000;
const ago = (hours: number) => new Date(Date.now() - hours * hour);

async function newProject() {
  const user = await prisma.user.create({
    data: { email: `${randomUUID()}@${runId}.test`, passwordHash: 'x' },
  });
  const project = await prisma.project.create({
    data: {
      name: runId,
      publicKey: `pk_${randomUUID()}`,
      members: { create: { userId: user.id, role: 'owner' } },
    },
  });
  const read = async (timeZone = 'UTC') =>
    overviewSchema.parse(await service.getOverview(user.id, project.id, timeZone));
  const visit = (startedAt: Date, deletedAt: Date | null = null) =>
    prisma.session.create({
      data: {
        id: randomUUID(),
        projectId: project.id,
        startUrl: '',
        browser: 'x',
        startedAt,
        deletedAt,
      },
    });
  const error = (type: string, firstSeenAt: Date, count = 1, status = 'open' as const) =>
    prisma.errorGroup.create({
      data: {
        projectId: project.id,
        fingerprint: randomUUID(),
        type,
        message: type,
        stack: 'at pay (https://shop.test/checkout.js:1:1)',
        count,
        status,
        firstSeenAt,
        lastSeenAt: new Date(),
      },
    });
  return { project, read, visit, error };
}

afterAll(async () => {
  await prisma.session.deleteMany({ where: { project: { name: runId } } });
  await prisma.project.deleteMany({ where: { name: runId } });
  await prisma.user.deleteMany({ where: { email: { endsWith: `@${runId}.test` } } });
  await prisma.$disconnect();
});

test('a new project has 14 empty days, and the last one is today', async () => {
  const { read } = await newProject();
  const { days, ...rest } = await read();
  expect(days).toHaveLength(14);
  expect(days.at(-1)).toEqual({
    day: new Date().toISOString().slice(0, 10),
    recordings: 0,
    withError: 0,
  });
  expect(rest).toEqual({ openErrors: 0, newErrors: 0, topNewError: null });
});

test('counts visits per day, those with an error once, and never deleted ones', async () => {
  const { read, visit, error } = await newProject();
  const now = new Date();
  const [broken] = await Promise.all([
    visit(now),
    visit(now),
    visit(now, now),
    visit(ago(24 * 20)),
  ]);
  const group = await error('TypeError', now);
  await prisma.errorEvent.createMany({
    data: [0, 1, 2].map((position) => ({
      sessionId: broken.id,
      seq: 0,
      position,
      groupId: group.id,
      occurredAt: now,
      receivedAt: now,
    })),
  });
  const { days } = await read();
  expect(days.at(-1)).toMatchObject({ recordings: 2, withError: 1 });
  expect(days.reduce((sum, day) => sum + day.recordings, 0)).toBe(2);
});

test('a day starts at midnight of the viewer', async () => {
  const { read, visit } = await newProject();
  // Two in the morning in Tokyo is still the day before in New York.
  const time = new Date(`${new Date(Date.now() - 48 * hour).toISOString().slice(0, 10)}T17:00:00Z`);
  await visit(time);
  const dayIn = async (timeZone: string) =>
    (await read(timeZone)).days.find((day) => day.recordings === 1)?.day;
  const [tokyo, newYork] = [await dayIn('Asia/Tokyo'), await dayIn('America/New_York')];
  expect(newYork).toBe(time.toISOString().slice(0, 10));
  expect(Date.parse(tokyo!) - Date.parse(newYork!)).toBe(24 * hour);
});

test('names the most frequent open error of the last 24 hours', async () => {
  const { read, error } = await newProject();
  await error('Old', ago(30), 900);
  await error('Rare', ago(2), 1);
  await error('Frequent', ago(3), 53);
  await error('Solved', ago(1), 100, 'resolved' as 'open');
  const overview = await read();
  expect(overview).toMatchObject({ openErrors: 3, newErrors: 2 });
  expect(overview.topNewError).toMatchObject({ type: 'Frequent', count: 53, file: 'checkout.js' });
  expect(overview.topNewError).not.toHaveProperty('stack');
});

test('a stranger gets no numbers', async () => {
  const { project } = await newProject();
  await expect(service.getOverview(randomUUID(), project.id, 'UTC')).rejects.toMatchObject({
    code: 'not_found',
  });
});

test.each(['+05:30', 'Mars/Base', "x'; DROP TABLE users", '', 'a'.repeat(200)])(
  'the time zone %j is refused',
  (timeZone) => {
    expect(overviewQuerySchema.safeParse({ timeZone }).success).toBe(false);
  },
);

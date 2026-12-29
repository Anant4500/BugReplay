import { randomUUID } from 'node:crypto';
import { createPrismaClient } from '@bugreplay/db';
import type { ErrorRecord, GroupErrorsJob } from '@bugreplay/shared';
import { Queue, QueueEvents } from 'bullmq';
import { Redis } from 'ioredis';
import { afterAll, expect, test } from 'vitest';
import { loadWorkerEnv } from '../env.ts';
import { createErrorsWorker } from './errors.worker.ts';
import { groupErrors, MAX_GROUPS_PER_PROJECT } from './group-errors.ts';

const env = loadWorkerEnv();
const prisma = createPrismaClient(env.DATABASE_URL);
const runId = randomUUID();

const makeError = (changes: Partial<ErrorRecord> = {}): ErrorRecord => ({
  type: 'TypeError',
  message: 'Cannot load order 1',
  stack: 'at pay (https://shop.test/checkout.js:1:1)',
  at: Date.now(),
  ...changes,
});

const newProject = () =>
  prisma.project.create({ data: { name: runId, publicKey: `pk_${randomUUID()}` } });
const newSession = (projectId: string) =>
  prisma.session.create({
    data: { id: randomUUID(), projectId, startUrl: 'https://shop.test/', browser: 'x' },
  });

/** A job as the API creates it, for a new recording. */
async function newJob(projectId: string, errors: ErrorRecord[], receivedAt = new Date()) {
  const session = await newSession(projectId);
  const job: GroupErrorsJob = {
    projectId,
    sessionId: session.id,
    seq: 0,
    receivedAt: receivedAt.toISOString(),
    errors,
  };
  return job;
}
/** Runs jobs the real way: through the queue, with two workers as in a larger installation. */
async function runInWorkers(jobs: GroupErrorsJob[]) {
  const queueName = `test-${randomUUID()}`;
  const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
  const eventsConnection = connection.duplicate();
  const queue = new Queue(queueName, { connection });
  // Every job that is waited for adds a listener.
  queue.setMaxListeners(0);
  const events = new QueueEvents(queueName, { connection: eventsConnection });
  await events.waitUntilReady();
  const added = await queue.addBulk(jobs.map((data) => ({ name: 'group', data })));
  const waiting = await queue.getWaitingCount();
  const workers = [1, 2].map(() =>
    createErrorsWorker(connection, prisma, () => Promise.resolve(), queueName),
  );

  await Promise.all(added.map((job) => job.waitUntilFinished(events, 9000)));
  await Promise.all(workers.map((worker) => worker.close()));
  await events.close();
  await queue.obliterate({ force: true });
  await queue.close();
  eventsConnection.disconnect();
  connection.disconnect();
  return { waiting };
}
const groupsOf = (projectId: string) =>
  prisma.errorGroup.findMany({ where: { projectId }, orderBy: { firstSeenAt: 'asc' } });

afterAll(async () => {
  await prisma.session.deleteMany({ where: { project: { name: runId } } });
  await prisma.project.deleteMany({ where: { name: runId } });
  await prisma.$disconnect();
});

test('T08: 100 identical errors at once make one group with the count 100', async () => {
  const { id } = await newProject();
  const jobs = await Promise.all(
    Array.from({ length: 100 }, (_, i) =>
      newJob(id, [makeError({ message: `Cannot load order ${i}` })]),
    ),
  );
  // All of them waited in the queue until a worker started.
  expect(await runInWorkers(jobs)).toEqual({ waiting: 100 });
  expect(await groupsOf(id)).toMatchObject([{ count: 100, status: 'open', type: 'TypeError' }]);
  expect(await prisma.errorEvent.count({ where: { group: { projectId: id } } })).toBe(100);
});

test('T09: a job that runs twice, also at the same moment, is counted once', async () => {
  const { id } = await newProject();
  const job = await newJob(id, [makeError(), makeError(), makeError({ type: 'RangeError' })]);
  await Promise.all([groupErrors(prisma, job), groupErrors(prisma, job)]);
  await groupErrors(prisma, job);
  const counts = (await groupsOf(id)).map(({ type, count }) => [type, count]);
  expect(Object.fromEntries(counts)).toEqual({ TypeError: 2, RangeError: 1 });
});

test('jobs with the same errors in another order do not block each other', async () => {
  const { id } = await newProject();
  const errors = Array.from({ length: 10 }, (_, i) => makeError({ type: `Error${'x'.repeat(i)}` }));
  const jobs = await Promise.all(
    Array.from({ length: 20 }, (_, i) => newJob(id, i % 2 ? errors : errors.toReversed())),
  );
  await runInWorkers(jobs);
  expect((await groupsOf(id)).map(({ count }) => count)).toEqual(Array(10).fill(20));
});

test('the same error in two projects makes two groups', async () => {
  const [first, second] = await Promise.all([newProject(), newProject()]);
  await groupErrors(prisma, await newJob(first.id, [makeError()]));
  await groupErrors(prisma, await newJob(second.id, [makeError()]));
  expect(await groupsOf(first.id)).toHaveLength(1);
  expect(await groupsOf(second.id)).toHaveLength(1);
});

test('a resolved error opens again, and an ignored one stays ignored but counts', async () => {
  const { id } = await newProject();
  for (const [status, expected] of [
    ['resolved', 'open'],
    ['ignored', 'ignored'],
  ] as const) {
    const job = await newJob(id, [makeError({ type: status })]);
    await groupErrors(prisma, job);
    await prisma.errorGroup.updateMany({
      where: { projectId: id, type: status },
      data: { status },
    });
    // The same job again is not a new error, so it must not open the group.
    await groupErrors(prisma, job);
    const find = () =>
      prisma.errorGroup.findFirstOrThrow({ where: { projectId: id, type: status } });
    expect(await find()).toMatchObject({ status, count: 1 });

    await groupErrors(prisma, await newJob(id, [makeError({ type: status })]));
    expect(await find()).toMatchObject({ status: expected, count: 2 });
  }
});

test('first and last times are right even if jobs finish in another order', async () => {
  const { id } = await newProject();
  const early = new Date('2026-12-01T10:00:00Z');
  const late = new Date('2026-12-02T10:00:00Z');
  await groupErrors(prisma, await newJob(id, [makeError()], late));
  await groupErrors(prisma, await newJob(id, [makeError()], early));
  expect(await groupsOf(id)).toMatchObject([{ lastSeenAt: late, count: 2 }]);
});

test('strange values are stored safely', async () => {
  const { id } = await newProject();
  const strange = makeError({
    type: 'a\0b',
    message: '\0',
    stack: '\0',
    at: Number.MAX_SAFE_INTEGER,
  });
  await groupErrors(prisma, await newJob(id, [strange]));
  expect(await groupsOf(id)).toMatchObject([{ type: 'ab', message: '', count: 1 }]);
});

test('errors of a deleted recording are dropped', async () => {
  const { id } = await newProject();
  const job = await newJob(id, [makeError()]);
  await prisma.session.delete({ where: { id: job.sessionId } });
  await expect(groupErrors(prisma, job)).resolves.toBeUndefined();
  expect(await groupsOf(id)).toEqual([]);
});

test('made-up errors cannot create endless groups, and known ones still count', async () => {
  const { id } = await newProject();
  await groupErrors(prisma, await newJob(id, [makeError()]));
  await prisma.errorGroup.createMany({
    data: Array.from({ length: MAX_GROUPS_PER_PROJECT - 1 }, (_, i) => ({
      projectId: id,
      fingerprint: `made-up-${i}`,
      type: 'x',
      message: 'x',
      stack: '',
      firstSeenAt: new Date(),
      lastSeenAt: new Date(),
    })),
  });
  await groupErrors(prisma, await newJob(id, [makeError({ type: 'New' }), makeError()]));
  expect(await prisma.errorGroup.count({ where: { projectId: id } })).toBe(MAX_GROUPS_PER_PROJECT);
  const known = await prisma.errorGroup.findFirstOrThrow({
    where: { projectId: id, type: 'TypeError' },
  });
  expect(known.count).toBe(2);
});

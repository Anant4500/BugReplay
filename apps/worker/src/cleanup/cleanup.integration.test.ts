import { randomUUID } from 'node:crypto';
import { createPrismaClient } from '@bugreplay/db';
import { daysAfter, daysBefore } from '@bugreplay/shared';
import { chunkKey, createStorage, storageEnvSchema } from '@bugreplay/storage';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { loadWorkerEnv } from '../env.ts';
import { createCleanupWorker, scheduleCleanup } from './cleanup.worker.ts';
import { deleteMarked, type CleanupTools } from './delete-marked.ts';
import { runCleanup } from './run-cleanup.ts';
import { sweepFiles } from './sweep-files.ts';

const env = loadWorkerEnv();
const prisma = createPrismaClient(env.DATABASE_URL);
const storage = createStorage(env);
const tools: CleanupTools = { prisma, storage };
const runId = randomUUID();

/**
 * "Today" for the cleanup. Other tests use the same database at the same time, and all of their data is
 * newer than this, so the cleanup cannot touch it.
 */
const today = new Date('2020-02-01T12:00:00Z');

const newProject = (deletedAt: Date | null = null) =>
  prisma.project.create({
    data: { name: runId, publicKey: `pk_${randomUUID()}`, deletedAt },
    select: { id: true },
  });

/** A recording with two files in S3, and an error. */
async function newRecording(
  projectId: string,
  { startedAt = today, deletedAt = null as Date | null } = {},
) {
  const id = randomUUID();
  const keys = [0, 1].map((seq) => chunkKey(projectId, id, seq));
  await Promise.all(keys.map((key) => storage.putOnce(key, Buffer.from('x'), 'text/plain')));
  const error = { fingerprint: id, type: 'TypeError', message: 'x', stack: '', count: 1 };
  const group = await prisma.errorGroup.create({
    data: { projectId, ...error, firstSeenAt: startedAt, lastSeenAt: startedAt },
  });
  await prisma.session.create({
    data: {
      id,
      projectId,
      startedAt,
      deletedAt,
      startUrl: 'https://shop.test/',
      browser: 'Chrome on Windows',
      chunks: { create: keys.map((s3Key, seq) => ({ seq, s3Key, bytes: 1 })) },
      errors: {
        create: {
          seq: 0,
          position: 0,
          groupId: group.id,
          occurredAt: startedAt,
          receivedAt: startedAt,
        },
      },
    },
  });
  return { id, keys, groupId: group.id };
}

async function filesOf(prefix: string, from = storage): Promise<string[]> {
  const keys: string[] = [];
  for await (const files of from.listFiles(prefix)) keys.push(...files.map(({ key }) => key));
  return keys;
}
const find = (id: string) =>
  prisma.session.findUnique({ where: { id }, include: { chunks: true, errors: true } });

beforeAll(() => storage.prepareBucket(env.WEB_ORIGIN, 16));
afterAll(async () => {
  const projects = await prisma.project.findMany({ where: { name: runId } });
  for (const { id } of projects) await storage.removeAll(`projects/${id}/`);
  await prisma.session.deleteMany({ where: { project: { name: runId } } });
  await prisma.project.deleteMany({ where: { name: runId } });
  await prisma.user.deleteMany({ where: { email: { endsWith: `@${runId}.test` } } });
  storage.close();
  await prisma.$disconnect();
});

test('T14: old recordings lose their files and data, and newer ones are untouched', async () => {
  const { id } = await newProject();
  const old = await newRecording(id, { startedAt: daysBefore(today, 14.01) });
  const recent = await newRecording(id, { startedAt: daysBefore(today, 13.99) });

  await runCleanup(tools, today);
  expect((await filesOf(`projects/${id}/`)).sort()).toEqual(recent.keys);
  expect(await find(old.id)).toMatchObject({ startUrl: '', browser: '', chunks: [], errors: [] });
  expect(await find(recent.id)).toMatchObject({ deletedAt: null, startUrl: 'https://shop.test/' });
  expect((await find(recent.id))!.chunks).toHaveLength(2);
  // The error itself stays in the list.
  expect(await prisma.errorGroup.count({ where: { id: old.groupId } })).toBe(1);

  // The empty row keeps late batches out for a day, and then it goes too.
  await runCleanup(tools, daysAfter(today, 0.9));
  expect(await find(old.id)).not.toBeNull();
  await runCleanup(tools, daysAfter(today, 1.1));
  expect(await find(old.id)).toBeNull();
});

test('errors, links and logins go when their time is over, and others stay', async () => {
  const { id } = await newProject();
  const user = await prisma.user.create({
    data: { email: `${randomUUID()}@${runId}.test`, passwordHash: 'x' },
  });
  await prisma.member.create({ data: { projectId: id, userId: user.id, role: 'member' } });
  const [ended, working] = [daysBefore(today, 0.01), daysAfter(today, 0.01)];
  const [first, second] = await Promise.all([newRecording(id), newRecording(id)]);
  const share = (sessionId: string, expiresAt: Date) => ({
    sessionId,
    projectId: id,
    createdById: user.id,
    tokenHash: randomUUID(),
    expiresAt,
  });
  await prisma.share.createMany({ data: [share(first.id, ended), share(second.id, working)] });
  await prisma.refreshToken.createMany({
    data: [ended, working].map((expiresAt) => ({ userId: user.id, tokenHash: 'x', expiresAt })),
  });
  await prisma.passwordLink.create({
    data: { userId: user.id, tokenHash: randomUUID(), expiresAt: ended },
  });
  const seen = (groupId: string, days: number) =>
    prisma.errorGroup.update({
      where: { id: groupId },
      data: { lastSeenAt: daysBefore(today, days) },
    });
  await seen(first.groupId, 90.01);
  await seen(second.groupId, 89.99);

  await runCleanup(tools, today);
  expect(await prisma.share.findMany({ where: { projectId: id } })).toMatchObject([
    { sessionId: second.id },
  ]);
  expect(await prisma.refreshToken.findMany({ where: { userId: user.id } })).toMatchObject([
    { expiresAt: working },
  ]);
  expect(await prisma.passwordLink.count({ where: { userId: user.id } })).toBe(0);
  expect(await prisma.errorGroup.findMany({ where: { projectId: id } })).toMatchObject([
    { id: second.groupId },
  ]);
});

test('when S3 is down nothing is forgotten, and the next attempt finishes', async () => {
  const { id } = await newProject();
  const recording = await newRecording(id, { deletedAt: today });
  const offline = createStorage({ ...env, S3_ENDPOINT: 'http://localhost:1' });
  const job = { kind: 'recording', id: recording.id } as const;
  await expect(deleteMarked({ prisma, storage: offline }, job)).rejects.toThrow();
  offline.close();
  // The rows still say where the files are.
  expect(await find(recording.id)).toMatchObject({ purgedAt: null });
  expect((await find(recording.id))!.chunks).toHaveLength(2);

  await deleteMarked(tools, job);
  expect(await filesOf(`projects/${id}/`)).toEqual([]);
  expect((await find(recording.id))!.chunks).toEqual([]);
});

test('one recording that fails does not hold up the others', async () => {
  const { id } = await newProject();
  const recordings = await Promise.all(
    Array.from({ length: 4 }, () => newRecording(id, { deletedAt: today })),
  );
  const broken = recordings[0]!;
  const removeAll = (prefix: string) =>
    prefix.includes(broken.id) ? Promise.reject(new Error('no')) : storage.removeAll(prefix);
  await expect(runCleanup({ prisma, storage: { ...storage, removeAll } }, today)).rejects.toThrow(
    '1 parts of the cleanup failed',
  );
  expect((await filesOf(`projects/${id}/`)).sort()).toEqual(broken.keys);

  // The next run finds it by its mark, although nobody asked again.
  await runCleanup(tools, today);
  expect(await filesOf(`projects/${id}/`)).toEqual([]);
});

test('T09: deleting twice and two cleanups at the same moment cause no problem', async () => {
  const { id } = await newProject();
  const { id: doomed } = await newProject(today);
  const old = await newRecording(id, { startedAt: daysBefore(today, 20) });
  await newRecording(doomed);
  await Promise.all([1, 2, 3].map(() => runCleanup(tools, today)));
  const job = { kind: 'recording', id: old.id } as const;
  await Promise.all([deleteMarked(tools, job), deleteMarked(tools, job)]);
  expect(await filesOf(`projects/${id}/`)).toEqual([]);
  expect(await prisma.project.count({ where: { id: doomed } })).toBe(0);
});

test('nothing is deleted without its mark, whatever a job says', async () => {
  const { id } = await newProject();
  const recording = await newRecording(id);
  await deleteMarked(tools, { kind: 'recording', id: recording.id });
  await deleteMarked(tools, { kind: 'project', id });
  await deleteMarked(tools, { kind: 'project', id: randomUUID() });
  expect(await filesOf(`projects/${id}/`)).toHaveLength(2);
  expect(await find(recording.id)).toMatchObject({ deletedAt: null });
});

test('a deleted project goes completely, and the project beside it stays', async () => {
  const [doomed, other] = [await newProject(today), await newProject()];
  await Promise.all([newRecording(doomed.id), newRecording(doomed.id), newRecording(other.id)]);
  await deleteMarked(tools, { kind: 'project', id: doomed.id });

  expect(await filesOf(`projects/${doomed.id}/`)).toEqual([]);
  expect(await prisma.project.count({ where: { id: doomed.id } })).toBe(0);
  expect(await prisma.session.count({ where: { projectId: doomed.id } })).toBe(0);
  expect(await prisma.errorGroup.count({ where: { projectId: doomed.id } })).toBe(0);
  expect(await filesOf(`projects/${other.id}/`)).toHaveLength(2);
  expect(await prisma.session.count({ where: { projectId: other.id } })).toBe(1);
});

test('files without a recording go after a day, but never new, used or unknown ones', async () => {
  // Its own bucket, because this looks at every file.
  const own = createStorage({
    ...storageEnvSchema.parse(process.env),
    S3_BUCKET: 'bugreplay-test-sweep',
  });
  await own.prepareBucket(env.WEB_ORIGIN, 16);
  for await (const files of own.listFiles('')) await own.removeFiles(files.map(({ key }) => key));
  const ownTools = { prisma, storage: own };
  const { id } = await newProject();
  const { keys } = await newRecording(id);
  const lost = [chunkKey(id, randomUUID(), 0), keys[0]!.replace('0.json.gz', '7.json.gz')];
  const unknown = [`projects/${id}/notes.txt`, 'backup/important.txt'];
  for (const key of [...keys, ...lost, ...unknown]) {
    await own.putOnce(key, Buffer.from('x'), 'text/plain');
  }

  // Just uploaded: their rows may be saved a moment later.
  expect(await sweepFiles(ownTools, new Date())).toBe(0);
  expect(await filesOf('', own)).toHaveLength(6);
  expect(await sweepFiles(ownTools, daysAfter(new Date(), 1.1))).toBe(2);
  expect((await filesOf('', own)).sort()).toEqual([...keys, ...unknown].sort());
  own.close();
});

test('the real queue deletes what was asked for, and plans one cleanup per hour', async () => {
  const queueName = `test-${randomUUID()}`;
  const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
  const queue = new Queue(queueName, { connection });
  const { id } = await newProject();
  const recording = await newRecording(id, { deletedAt: today });

  // Two workers start at the same moment.
  await Promise.all([
    scheduleCleanup(connection, queueName),
    scheduleCleanup(connection, queueName),
  ]);
  expect(await queue.getJobSchedulers()).toMatchObject([{ name: 'cleanup', every: 3_600_000 }]);
  // Only the plan is checked here: a real run would use today's date for everyone's test data.
  await queue.removeJobScheduler('hourly');
  await queue.drain(true);

  await queue.add('delete', { kind: 'recording', id: recording.id });
  const worker = createCleanupWorker(connection, tools, queueName);
  await vi.waitFor(async () => expect((await find(recording.id))!.purgedAt).not.toBeNull(), {
    timeout: 4000,
  });
  await worker.close();
  expect(await filesOf(`projects/${id}/`)).toEqual([]);
  await queue.obliterate({ force: true });
  await queue.close();
  connection.disconnect();
});

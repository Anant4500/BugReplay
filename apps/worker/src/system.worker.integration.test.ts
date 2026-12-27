import { randomUUID } from 'node:crypto';
import { Queue, QueueEvents } from 'bullmq';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { loadWorkerEnv } from './env.ts';
import { createSystemWorker } from './system.worker.ts';

const { REDIS_URL } = loadWorkerEnv();
// A unique queue name keeps a running dev worker from taking the test's jobs.
const queueName = `test-${randomUUID()}`;
const connection = new Redis(REDIS_URL, { maxRetriesPerRequest: null });
const eventsConnection = connection.duplicate();
const queue = new Queue(queueName, { connection });
const events = new QueueEvents(queueName, { connection: eventsConnection });
const worker = createSystemWorker(connection, queueName);

beforeAll(async () => {
  await events.waitUntilReady();
});
afterAll(async () => {
  await worker.close();
  await events.close();
  await queue.obliterate({ force: true });
  await queue.close();
  eventsConnection.disconnect();
  connection.disconnect();
});

test('the worker completes a ping job', async () => {
  const job = await queue.add('ping', {});
  expect(await job.waitUntilFinished(events, 4000)).toBe('pong');
});

test('an unknown job fails instead of passing silently', async () => {
  const job = await queue.add('mystery', {});
  await expect(job.waitUntilFinished(events, 4000)).rejects.toThrow('Unknown job: mystery');
});

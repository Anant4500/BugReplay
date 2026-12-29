import { CLEANUP_QUEUE, deletionJobSchema } from '@bugreplay/shared';
import { Queue, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { deleteMarked, type CleanupTools } from './delete-marked.ts';
import { runCleanup } from './run-cleanup.ts';

const HOUR = 60 * 60_000;

/**
 * Plans the hourly cleanup. The plan lives in Redis under one name, so several workers still make only
 * one cleanup per hour.
 */
export async function scheduleCleanup(connection: Redis, queueName = CLEANUP_QUEUE): Promise<void> {
  const queue = new Queue(queueName, { connection });
  queue.on('error', () => {});
  await queue.upsertJobScheduler(
    'hourly',
    { every: HOUR },
    { name: 'cleanup', opts: { removeOnComplete: true, removeOnFail: { count: 100 } } },
  );
  await queue.close();
}

export function createCleanupWorker(
  connection: Redis,
  tools: CleanupTools,
  queueName = CLEANUP_QUEUE,
) {
  return new Worker(
    queueName,
    async (job) => {
      if (job.name === 'cleanup') await runCleanup(tools);
      else await deleteMarked(tools, deletionJobSchema.parse(job.data));
    },
    // More than one, so a long cleanup does not hold up a deletion that someone asked for.
    { connection, concurrency: 3 },
  );
}

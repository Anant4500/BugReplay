import { CLEANUP_QUEUE, type DeletionJob } from '@bugreplay/shared';
import { Queue } from 'bullmq';
import type { Redis } from 'ioredis';

/** Asks the worker to remove the data of something that is already marked as deleted. */
export type QueueDeletion = (job: DeletionJob) => Promise<void>;

export function createCleanupQueue(connection: Redis, queueName = CLEANUP_QUEUE) {
  const queue = new Queue<DeletionJob>(queueName, {
    connection,
    defaultJobOptions: {
      // About 17 minutes in total. After that, the hourly cleanup takes over.
      attempts: 11,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: true,
      removeOnFail: true,
    },
  });
  // Connection problems are already reported by the shared connection.
  queue.on('error', () => {});

  const queueDeletion: QueueDeletion = async (job) => {
    try {
      await queue.add('delete', job, { jobId: `${job.kind}-${job.id}` });
    } catch {
      // Not a failure for the user: the mark is saved, and the hourly cleanup looks for marks.
      console.error('A deletion could not be queued. The hourly cleanup will do it.');
    }
  };
  return { queueDeletion, close: () => queue.close() };
}

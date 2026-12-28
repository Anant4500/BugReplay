import { ERROR_QUEUE, type GroupErrorsJob } from '@bugreplay/shared';
import { Queue } from 'bullmq';
import type { Redis } from 'ioredis';

/** Hands errors to the worker. It must be safe to call twice for the same batch. */
export type QueueErrors = (job: GroupErrorsJob) => Promise<void>;

export function createErrorQueue(connection: Redis, queueName = ERROR_QUEUE) {
  const queue = new Queue<GroupErrorsJob>(queueName, {
    connection,
    defaultJobOptions: {
      // 1 s, 2 s, 4 s and so on: about 17 minutes in total, enough for a database restart.
      attempts: 11,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: true,
      // Kept for a week, to find out what went wrong.
      removeOnFail: { age: 7 * 24 * 60 * 60, count: 1000 },
    },
  });
  // Connection problems are already reported by the shared connection.
  queue.on('error', () => {});

  const queueErrors: QueueErrors = async (job) => {
    // The id stops the same batch from waiting twice.
    await queue.add('group', job, { jobId: `${job.sessionId}-${job.seq}` });
  };
  return { queueErrors, close: () => queue.close() };
}

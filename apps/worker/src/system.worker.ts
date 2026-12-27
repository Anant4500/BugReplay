import { Worker } from 'bullmq';
import type { Redis } from 'ioredis';

export const SYSTEM_QUEUE = 'system';

/** Proves that jobs flow through Redis. Real jobs arrive with M7, M8 and M10. */
export function createSystemWorker(connection: Redis, queueName = SYSTEM_QUEUE) {
  return new Worker(
    queueName,
    (job) => {
      if (job.name === 'ping') return Promise.resolve('pong');
      return Promise.reject(new Error(`Unknown job: ${job.name}`));
    },
    { connection },
  );
}

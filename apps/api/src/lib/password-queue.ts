import { PASSWORD_QUEUE, type PasswordEmailJob } from '@bugreplay/shared';
import { Queue } from 'bullmq';
import type { Redis } from 'ioredis';

/** Asks the worker to send a link for a new password. It looks itself whether the account exists. */
export type QueuePasswordEmail = (job: PasswordEmailJob) => Promise<void>;

export function createPasswordQueue(connection: Redis, queueName = PASSWORD_QUEUE) {
  const queue = new Queue<PasswordEmailJob>(queueName, {
    connection,
    defaultJobOptions: {
      // About 17 minutes in total. Nobody waits longer for such an email.
      attempts: 11,
      backoff: { type: 'exponential', delay: 1000 },
      // The job contains an email address, so nothing of it is kept.
      removeOnComplete: true,
      removeOnFail: true,
    },
  });
  // Connection problems are already reported by the shared connection.
  queue.on('error', () => {});

  const queuePasswordEmail: QueuePasswordEmail = async (job) => {
    await queue.add('send', job);
  };
  return { queuePasswordEmail, close: () => queue.close() };
}

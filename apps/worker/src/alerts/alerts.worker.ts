import { ALERT_QUEUE, sendAlertJobSchema, type SendAlertJob } from '@bugreplay/shared';
import { Queue, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { sendAlert } from './send-alert.ts';

/** Asks for an alert to be sent. Safe to call twice for the same alert. */
export type QueueAlert = (alertId: string) => Promise<void>;

export function createAlertQueue(connection: Redis, queueName = ALERT_QUEUE) {
  const queue = new Queue<SendAlertJob>(queueName, {
    connection,
    defaultJobOptions: {
      // 1 s, 2 s, 4 s and so on: about nine hours, because a mail server can be down for long.
      attempts: 16,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: true,
      removeOnFail: { age: 7 * 24 * 60 * 60, count: 1000 },
    },
  });
  // Connection problems are already reported by the workers.
  queue.on('error', () => {});

  const queueAlert: QueueAlert = async (alertId) => {
    await queue.add('send', { alertId }, { jobId: alertId });
  };
  return { queueAlert, close: () => queue.close() };
}

export function createAlertsWorker(
  connection: Redis,
  options: Parameters<typeof sendAlert>[0],
  queueName = ALERT_QUEUE,
) {
  return new Worker(
    queueName,
    async (job) => {
      await sendAlert(options, sendAlertJobSchema.parse(job.data).alertId);
    },
    { connection, concurrency: 5 },
  );
}

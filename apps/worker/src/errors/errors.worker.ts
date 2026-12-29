import type { PrismaClient } from '@bugreplay/db';
import { ERROR_QUEUE, groupErrorsJobSchema } from '@bugreplay/shared';
import { Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import type { QueueAlert } from '../alerts/alerts.worker.ts';
import { findWaitingAlerts } from '../alerts/create-alerts.ts';
import { groupErrors } from './group-errors.ts';

export function createErrorsWorker(
  connection: Redis,
  prisma: PrismaClient,
  queueAlert: QueueAlert,
  queueName = ERROR_QUEUE,
) {
  return new Worker(
    queueName,
    async (job) => {
      const batch = groupErrorsJobSchema.parse(job.data);
      await groupErrors(prisma, batch);
      // Read from the database and not from memory: if the worker stops right here, the job runs again
      // and still finds them.
      for (const alertId of await findWaitingAlerts(prisma, batch)) await queueAlert(alertId);
    },
    { connection, concurrency: 5 },
  );
}

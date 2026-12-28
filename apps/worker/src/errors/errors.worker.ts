import type { PrismaClient } from '@bugreplay/db';
import { ERROR_QUEUE, groupErrorsJobSchema } from '@bugreplay/shared';
import { Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { groupErrors } from './group-errors.ts';

export function createErrorsWorker(
  connection: Redis,
  prisma: PrismaClient,
  queueName = ERROR_QUEUE,
) {
  return new Worker(
    queueName,
    async (job) => {
      await groupErrors(prisma, groupErrorsJobSchema.parse(job.data));
    },
    { connection, concurrency: 5 },
  );
}

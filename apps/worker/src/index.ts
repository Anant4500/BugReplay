import { createPrismaClient } from '@bugreplay/db';
import { describeError } from '@bugreplay/shared';
import { Redis } from 'ioredis';
import { loadWorkerEnv } from './env.ts';
import { createErrorsWorker } from './errors/errors.worker.ts';
import { createSystemWorker } from './system.worker.ts';

const env = loadWorkerEnv();
const prisma = createPrismaClient(env.DATABASE_URL);
// BullMQ workers wait on Redis for long periods, so commands must never give up.
const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
const workers = [createSystemWorker(connection), createErrorsWorker(connection, prisma)];

for (const worker of workers) {
  // This also reports Redis connection errors.
  worker.on('error', (error) => console.error(`Worker ${worker.name}: ${describeError(error)}`));
  // Only the name: the message of a database error can contain data from a recording.
  worker.on('failed', (job, error) =>
    console.error(`Job ${job?.id} in ${worker.name} failed: ${error.name}`),
  );
}
await Promise.all(workers.map((worker) => worker.waitUntilReady()));
console.log('Worker ready');

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  // close() lets the current jobs finish.
  await Promise.allSettled(workers.map((worker) => worker.close()));
  connection.disconnect();
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

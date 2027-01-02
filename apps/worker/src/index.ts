import { writeFileSync } from 'node:fs';
import { createPrismaClient } from '@bugreplay/db';
import { describeError } from '@bugreplay/shared';
import { createStorage } from '@bugreplay/storage';
import { Redis } from 'ioredis';
import { createAlertQueue, createAlertsWorker } from './alerts/alerts.worker.ts';
import { createMailer } from './alerts/mailer.ts';
import { createCleanupWorker, scheduleCleanup } from './cleanup/cleanup.worker.ts';
import { loadWorkerEnv } from './env.ts';
import { createErrorsWorker } from './errors/errors.worker.ts';
import { createPasswordWorker } from './passwords/password.worker.ts';

const env = loadWorkerEnv();
const prisma = createPrismaClient(env.DATABASE_URL);
// BullMQ workers wait on Redis for long periods, so commands must never give up.
const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
const mailer = createMailer(env.SMTP_URL, env.MAIL_FROM);
const storage = createStorage(env);
const alertQueue = createAlertQueue(connection);
const workers = [
  createErrorsWorker(connection, prisma, alertQueue.queueAlert),
  createAlertsWorker(connection, { prisma, mailer, dashboardUrl: env.WEB_ORIGIN }),
  createCleanupWorker(connection, { prisma, storage }),
  createPasswordWorker(connection, { prisma, mailer, dashboardUrl: env.WEB_ORIGIN }),
];

for (const worker of workers) {
  // This also reports Redis connection errors.
  worker.on('error', (error) => console.error(`Worker ${worker.name}: ${describeError(error)}`));
  // Only the name: the message of a database error can contain data from a recording.
  worker.on('failed', (job, error) =>
    console.error(`Job ${job?.id} in ${worker.name} failed: ${error.name}`),
  );
}
await Promise.all(workers.map((worker) => worker.waitUntilReady()));
await scheduleCleanup(connection);
// The worker opens no port, so Docker looks for this file to see whether it works.
if (env.READY_FILE) writeFileSync(env.READY_FILE, '');
console.log('Worker ready');

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  // close() lets the current jobs finish.
  await Promise.allSettled(workers.map((worker) => worker.close()));
  await alertQueue.close().catch(() => {});
  mailer.close();
  storage.close();
  connection.disconnect();
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

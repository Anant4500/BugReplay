import { describeError } from '@bugreplay/shared';
import { Redis } from 'ioredis';
import { loadWorkerEnv } from './env.ts';
import { createSystemWorker } from './system.worker.ts';

const env = loadWorkerEnv();
// BullMQ workers wait on Redis for long periods, so commands must never give up.
const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
const worker = createSystemWorker(connection);
worker.on('ready', () => console.log('Worker ready'));
// This also reports Redis connection errors.
worker.on('error', (error) => console.error(`Worker: ${describeError(error)}`));
worker.on('failed', (job, error) => console.error(`Job ${job?.id} failed: ${error.message}`));

let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  // close() lets the current job finish.
  void worker.close().finally(() => {
    connection.disconnect();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

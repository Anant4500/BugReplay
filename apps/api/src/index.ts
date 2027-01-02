import { createPrismaClient } from '@bugreplay/db';
import { describeError } from '@bugreplay/shared';
import { createStorage } from '@bugreplay/storage';
import { Redis } from 'ioredis';
import { createApp } from './app.ts';
import { loadApiEnv } from './env.ts';
import { createCleanupQueue } from './lib/cleanup-queue.ts';
import { createErrorQueue } from './lib/error-queue.ts';
import { createPasswordQueue } from './lib/password-queue.ts';
import { redisLimiterStore } from './middleware/rate-limit.ts';
import { createIngestUsage } from './modules/ingest/ingest-usage.ts';

const env = loadApiEnv();
const prisma = createPrismaClient(env.DATABASE_URL);
const storage = createStorage(env);
const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1 });
redis.on('error', (error) => console.error(`Redis: ${describeError(error)}`));

const errorQueue = createErrorQueue(redis);
const cleanupQueue = createCleanupQueue(redis);
const passwordQueue = createPasswordQueue(redis);

const app = createApp({
  webOrigin: env.WEB_ORIGIN,
  jwtSecret: env.JWT_ACCESS_SECRET,
  prisma,
  storage,
  queueErrors: errorQueue.queueErrors,
  queueDeletion: cleanupQueue.queueDeletion,
  queuePasswordEmail: passwordQueue.queuePasswordEmail,
  demoProjectKey: env.DEMO_PROJECT_KEY,
  isRegistrationOpen: env.REGISTRATION === 'open',
  trustProxyHops: env.TRUST_PROXY_HOPS,
  limiterStore: redisLimiterStore(redis),
  ingestUsage: createIngestUsage(redis),
  healthChecks: {
    database: () => prisma.$queryRaw`SELECT 1`,
    redis: () => redis.ping(),
    storage: () => storage.ping(),
  },
});

const server = app.listen(env.API_PORT, env.API_HOST, (error) => {
  if (error) throw error;
  console.log(`API ready on http://${env.API_HOST}:${env.API_PORT}`);
});

let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  // Finish open requests first, then close the connections they use.
  server.close(() => {
    storage.close();
    void Promise.allSettled([
      errorQueue.close(),
      cleanupQueue.close(),
      passwordQueue.close(),
      prisma.$disconnect(),
    ]).finally(() => {
      redis.disconnect();
      process.exit(0);
    });
  });
  server.closeIdleConnections();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

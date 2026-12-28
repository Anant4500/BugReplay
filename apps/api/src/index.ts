import { createPrismaClient } from '@bugreplay/db';
import { describeError } from '@bugreplay/shared';
import { Redis } from 'ioredis';
import { createApp } from './app.ts';
import { loadApiEnv } from './env.ts';
import { createStorage } from './lib/storage.ts';
import { redisLimiterStore } from './middleware/rate-limit.ts';
import { createAccessTokens } from './modules/auth/access-token.ts';
import { createAuthService } from './modules/auth/auth.service.ts';

const env = loadApiEnv();
const prisma = createPrismaClient(env.DATABASE_URL);
const storage = createStorage(env);
const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1 });
redis.on('error', (error) => console.error(`Redis: ${describeError(error)}`));

const accessTokens = createAccessTokens(env.JWT_ACCESS_SECRET);

const app = createApp({
  webOrigin: env.WEB_ORIGIN,
  authService: createAuthService({ prisma, accessTokens }),
  accessTokens,
  limiterStore: redisLimiterStore(redis),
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
    redis.disconnect();
    storage.close();
    void prisma.$disconnect().finally(() => process.exit(0));
  });
  server.closeIdleConnections();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

import { createPrismaClient } from '@bugreplay/db';
import { Redis } from 'ioredis';
import prepareDatabase from '../../../tests/integration-setup.ts';
import { loadApiEnv } from '../../api/src/env.ts';
import { createStorage } from '../../api/src/lib/storage.ts';
import { e2eEnv } from './env.ts';

/** Prepares the services and removes what an earlier run left behind. */
export default async function setup() {
  await prepareDatabase();
  const storage = createStorage(loadApiEnv(e2eEnv));
  await storage.prepareBucket(e2eEnv.WEB_ORIGIN);

  // Database 1 belongs to these tests alone. This also resets the limit on registrations.
  const redis = new Redis(e2eEnv.REDIS_URL);
  await redis.flushdb();
  redis.disconnect();

  const prisma = createPrismaClient(e2eEnv.DATABASE_URL);
  const project = { members: { some: { user: { email: { endsWith: '@e2e.test' } } } } };
  const chunks = await prisma.chunk.findMany({ where: { session: { project } } });
  await Promise.all(chunks.map(({ s3Key }) => storage.remove(s3Key)));
  await prisma.session.deleteMany({ where: { project } });
  await prisma.project.deleteMany({ where: project });
  await prisma.user.deleteMany({ where: { email: { endsWith: '@e2e.test' } } });
  await prisma.$disconnect();
  storage.close();
}

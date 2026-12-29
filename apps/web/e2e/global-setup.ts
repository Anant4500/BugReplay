import { createPrismaClient } from '@bugreplay/db';
import { createStorage } from '@bugreplay/storage';
import { Redis } from 'ioredis';
import prepareDatabase from '../../../tests/integration-setup.ts';
import { loadApiEnv } from '../../api/src/env.ts';
import { setUpDemo } from '../../api/src/modules/share/setup-demo.ts';
import { demoShopUrl, e2eEnv } from './env.ts';

/** Prepares the services and removes what an earlier run left behind. */
export default async function setup() {
  await prepareDatabase();
  const storage = createStorage(loadApiEnv(e2eEnv));
  await storage.prepareBucket(e2eEnv.WEB_ORIGIN, 16);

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
  // The project of the demo shop belongs to someone who never logs in here.
  const email = 'demo-owner@e2e.test';
  await prisma.user.create({ data: { email, passwordHash: 'not-used' } });
  await setUpDemo(prisma, { publicKey: e2eEnv.DEMO_PROJECT_KEY, shopUrl: demoShopUrl, email });
  await prisma.$disconnect();
  storage.close();
}

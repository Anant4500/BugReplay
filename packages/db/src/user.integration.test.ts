import { randomUUID } from 'node:crypto';
import { afterAll, expect, test } from 'vitest';
import { createPrismaClient } from './index.ts';

const prisma = createPrismaClient(process.env.DATABASE_URL!);
const email = `${randomUUID()}@example.test`;

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email } });
  await prisma.$disconnect();
});

test('a user is saved and read back, and the email is unique', async () => {
  const data = { email, passwordHash: 'not-a-real-hash' };
  const created = await prisma.user.create({ data });
  expect(await prisma.user.findUnique({ where: { email } })).toEqual(created);
  await expect(prisma.user.create({ data })).rejects.toMatchObject({ code: 'P2002' });
});

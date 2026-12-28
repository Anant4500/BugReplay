import { randomUUID } from 'node:crypto';
import { createPrismaClient } from '@bugreplay/db';
import { afterAll, expect, test } from 'vitest';
import { loadApiEnv } from '../env.ts';
import { toLogText } from './error-log.ts';

const prisma = createPrismaClient(loadApiEnv().DATABASE_URL);
afterAll(() => prisma.$disconnect());

test('a real Prisma error is logged without the values from its query', async () => {
  const data = { email: `${randomUUID()}@log.test`, passwordHash: 'secret-hash', wrong: true };
  const error: unknown = await prisma.user.create({ data }).catch((caught: unknown) => caught);
  // Proves the danger is real: if Prisma stops doing this, toLogText can become simpler.
  expect(String(error)).toContain('secret-hash');

  const text = toLogText(error);
  expect(text).not.toContain('secret-hash');
  expect(text).not.toContain('@log.test');
  expect(text).toContain('PrismaClientValidationError');
  expect(text).toContain('error-log.integration.test.ts');
});

test('other errors keep their message and location', () => {
  expect(toLogText(new Error('disk is full'))).toMatch(/disk is full\n\s+at /);
  expect(toLogText('not an error')).toBe('Unknown error');
});

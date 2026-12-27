import { expect, test } from 'vitest';
import { z } from 'zod';
import { parseEnv } from './env.ts';

const schema = z.object({ DATABASE_URL: z.url(), PORT: z.coerce.number().int().default(4000) });

test('returns typed values and applies defaults', () => {
  expect(parseEnv(schema, { DATABASE_URL: 'postgresql://localhost/app' })).toEqual({
    DATABASE_URL: 'postgresql://localhost/app',
    PORT: 4000,
  });
});

test('names every missing or invalid variable', () => {
  expect(() => parseEnv(schema, { PORT: 'abc' })).toThrow(/DATABASE_URL: missing[\s\S]*PORT: /);
});

test('never prints the value of an invalid variable', () => {
  expect(() => parseEnv(schema, { DATABASE_URL: 'my-secret' })).toThrow(
    expect.objectContaining({ message: expect.not.stringContaining('my-secret') as string }),
  );
});

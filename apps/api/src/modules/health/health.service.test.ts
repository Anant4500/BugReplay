import { expect, test } from 'vitest';
import { getHealth } from './health.service.ts';

test('a check that never finishes is reported as down', async () => {
  const health = await getHealth(
    {
      database: () => new Promise(() => {}),
      redis: () => Promise.resolve(),
      storage: () => Promise.resolve(),
    },
    20,
  );
  expect(health).toEqual({
    status: 'unavailable',
    checks: { database: 'down', redis: 'up', storage: 'up' },
  });
});

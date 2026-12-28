import { expect, test } from 'vitest';
import { loadApiEnv } from './env.ts';

const valid = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/app',
  REDIS_URL: 'redis://localhost:6379',
  S3_REGION: 'us-east-1',
  S3_BUCKET: 'bugreplay',
  WEB_ORIGIN: 'http://localhost:5173',
  JWT_ACCESS_SECRET: 'a-test-secret-with-at-least-32-characters',
};

test('accepts a valid setup without S3 keys, as on AWS with a role', () => {
  expect(loadApiEnv(valid)).toMatchObject({ API_PORT: 4000, API_HOST: 'localhost' });
});

test.each([
  ['DATABASE_URL', { DATABASE_URL: undefined }],
  ['DATABASE_URL', { DATABASE_URL: 'mysql://localhost/app' }],
  ['JWT_ACCESS_SECRET', { JWT_ACCESS_SECRET: 'too-short' }],
  ['API_PORT', { API_PORT: '99999' }],
  ['WEB_ORIGIN', { WEB_ORIGIN: 'http://localhost:5173/' }],
  ['S3_SECRET_ACCESS_KEY', { S3_ACCESS_KEY_ID: 'only-one-key' }],
])('rejects a bad %s', (name, override) => {
  expect(() => loadApiEnv({ ...valid, ...override })).toThrow(name);
});

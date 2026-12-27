import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { loadApiEnv } from '../env.ts';
import { createStorage } from './storage.ts';

const env = loadApiEnv();
const storage = createStorage(env);
const key = `test/${randomUUID()}.txt`;

beforeAll(async () => {
  await storage.prepareBucket(env.WEB_ORIGIN);
  await storage.put(key, Buffer.from('hello replay'), 'text/plain');
});
afterAll(async () => {
  await storage.remove(key);
  storage.close();
});

test('the dashboard can download a file through a signed URL', async () => {
  const url = await storage.signedDownloadUrl(key, 60);
  const response = await fetch(url, { headers: { Origin: env.WEB_ORIGIN } });
  expect(response.status).toBe(200);
  expect(await response.text()).toBe('hello replay');
  expect(response.headers.get('access-control-allow-origin')).toBe(env.WEB_ORIGIN);
});

test('the same file is refused without a signature', async () => {
  const url = await storage.signedDownloadUrl(key, 60);
  const response = await fetch(url.split('?')[0]!);
  expect(response.status).toBe(403);
});

test('another website gets no CORS permission', async () => {
  const url = await storage.signedDownloadUrl(key, 60);
  const response = await fetch(url, { headers: { Origin: 'https://evil.test' } });
  expect(response.headers.get('access-control-allow-origin')).toBeNull();
});

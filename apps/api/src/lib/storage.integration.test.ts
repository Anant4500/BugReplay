import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { loadApiEnv } from '../env.ts';
import { createStorage } from './storage.ts';

const env = loadApiEnv();
const storage = createStorage(env);
const key = `test/${randomUUID()}.txt`;

beforeAll(async () => {
  await storage.prepareBucket(env.WEB_ORIGIN);
  await storage.putOnce(key, Buffer.from('hello replay'), 'text/plain');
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

test('a file is never overwritten, even by uploads at the same moment', async () => {
  const other = `${key}.race`;
  const sizes = await Promise.all(
    ['a', 'bb', 'ccc', 'dddd'].map((text) =>
      storage.putOnce(other, Buffer.from(text), 'text/plain'),
    ),
  );
  const stored = await (await fetch(await storage.signedDownloadUrl(other, 60))).text();
  // Everyone learns the size of the file that was really kept.
  expect(sizes).toEqual(Array(4).fill(stored.length));
  expect(await storage.putOnce(key, Buffer.from('changed'), 'text/plain')).toBe(12);
  await storage.remove(other);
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

import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { storageEnvSchema } from './env.ts';
import { createStorage } from './storage.ts';

const env = storageEnvSchema.parse(process.env);
const webOrigin = process.env.WEB_ORIGIN!;
const storage = createStorage(env);
const key = `test/${randomUUID()}.txt`;

beforeAll(async () => {
  await storage.prepareBucket(webOrigin);
  await storage.putOnce(key, Buffer.from('hello replay'), 'text/plain');
});
afterAll(async () => {
  await storage.remove(key);
  storage.close();
});

test('the dashboard can download a file through a signed URL', async () => {
  const url = await storage.signedDownloadUrl(key, 60);
  const response = await fetch(url, { headers: { Origin: webOrigin } });
  expect(response.status).toBe(200);
  expect(await response.text()).toBe('hello replay');
  expect(response.headers.get('access-control-allow-origin')).toBe(webOrigin);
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

test('a folder is removed completely, also if it is large, and nothing beside it', async () => {
  const id = randomUUID();
  const put = (name: string) => storage.putOnce(name, Buffer.from('x'), 'text/plain');
  const names = Array.from({ length: 1100 }, (_, i) => `projects/${id}/${i}`);
  // S3 lists 1,000 files at most per request.
  for (let i = 0; i < names.length; i += 100) await Promise.all(names.slice(i, i + 100).map(put));
  const neighbour = `projects/${id}-other/1`;
  await put(neighbour);

  const count = async (prefix: string) => {
    let total = 0;
    for await (const files of storage.listFiles(prefix)) total += files.length;
    return total;
  };
  expect(await count(`projects/${id}/`)).toBe(1100);
  await storage.removeAll(`projects/${id}/`);
  expect(await count(`projects/${id}/`)).toBe(0);
  expect(await count(neighbour)).toBe(1);
  // Again is fine.
  await storage.removeAll(`projects/${id}/`);
  await storage.remove(neighbour);
});

test.each(['', '/', 'projects/', 'projects/1', 'test/'])(
  'removing the folder %j is refused',
  async (prefix) => {
    await expect(storage.removeAll(prefix)).rejects.toThrow('not the folder of a project');
  },
);

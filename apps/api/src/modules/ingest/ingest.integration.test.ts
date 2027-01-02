import { randomBytes, randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { createPrismaClient } from '@bugreplay/db';
import { MAX_BODY_BYTES, type GroupErrorsJob } from '@bugreplay/shared';
import type { ChunkStorage } from '@bugreplay/storage';
import { MemoryStore } from 'express-rate-limit';
import { Redis } from 'ioredis';
import request from 'supertest';
import { afterAll, afterEach, expect, test, vi } from 'vitest';
import { createApp } from '../../app.ts';
import { loadApiEnv } from '../../env.ts';
import { createErrorQueue, type QueueErrors } from '../../lib/error-queue.ts';
import { redisLimiterStore } from '../../middleware/rate-limit.ts';
import { defaultIngestLimits, type IngestLimits } from './ingest-limits.ts';
import { createIngestUsage } from './ingest-usage.ts';

const env = loadApiEnv();
const prisma = createPrismaClient(env.DATABASE_URL);
const redis = new Redis(env.REDIS_URL);
const runId = randomUUID();
const usage = createIngestUsage(redis, `test:${runId}`);
/** Remembers files in memory. The real storage is tested with the sessions. */
const files = new Map<string, Uint8Array>();
const storage: ChunkStorage = {
  putOnce: (key, body) => {
    if (!files.has(key)) files.set(key, body);
    return Promise.resolve(files.get(key)!.length);
  },
  signedDownloadUrl: (key) => Promise.resolve(`https://storage.test/${key}`),
};
/** What the worker would get. */
const queued: GroupErrorsJob[] = [];
const up = () => Promise.resolve();
const website = 'https://shop.test';

const remember: QueueErrors = (job) => {
  queued.push(job);
  return Promise.resolve();
};

function buildApp(
  limits: Partial<IngestLimits> = {},
  connection = redis,
  queueErrors: QueueErrors = remember,
) {
  const isRealRedis = connection === redis;
  return createApp({
    webOrigin: env.WEB_ORIGIN,
    jwtSecret: env.JWT_ACCESS_SECRET,
    prisma,
    storage,
    queueErrors,
    queueDeletion: () => Promise.resolve(),
    queuePasswordEmail: () => Promise.resolve(),
    bcryptCost: 4,
    healthChecks: { database: up, redis: up, storage: up },
    limiterStore: isRealRedis ? () => new MemoryStore() : redisLimiterStore(connection),
    ingestUsage: isRealRedis ? usage : createIngestUsage(connection),
    ingestLimits: { ...defaultIngestLimits, ...limits },
  });
}
const app = buildApp();

async function newProject(allowedOrigins = [website]) {
  return prisma.project.create({
    data: { name: runId, publicKey: `pk_${randomUUID()}`, allowedOrigins },
    select: { id: true, publicKey: true },
  });
}

const batch = () => ({
  sessionId: randomUUID(),
  seq: 0,
  url: `${website}/cart`,
  events: [{ type: 4, timestamp: Date.now(), data: { href: website } }],
  errors: [],
  network: [],
});

interface SendOptions {
  to?: typeof app;
  origin?: string | null;
  body?: Buffer;
  gzip?: boolean;
}

/** Sends a batch the way the SDK does. */
function send(key: string, options: SendOptions = {}) {
  const { to = app, origin = website, gzip = true } = options;
  const body = options.body ?? gzipSync(JSON.stringify(batch()));
  const call = request(to)
    .post('/ingest/v1/batch')
    .query({ key, ...(gzip && { gzip: '1' }) })
    .set('Content-Type', 'text/plain');
  if (origin !== null) call.set('Origin', origin);
  return call.send(body);
}

afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(async () => {
  await prisma.session.deleteMany({ where: { project: { name: runId } } });
  await prisma.project.deleteMany({ where: { name: runId } });
  const keys = await redis.keys(`test:${runId}:*`);
  if (keys.length > 0) await redis.del(keys);
  redis.disconnect();
  await prisma.$disconnect();
});

test('a batch from an allowed website is accepted', async () => {
  const { publicKey } = await newProject();
  const compressed = await send(publicKey);
  expect(compressed.status).toBe(202);
  expect(compressed.text).toBe('');
  const plain = Buffer.from(JSON.stringify(batch()));
  expect((await send(publicKey, { body: plain, gzip: false })).status).toBe(202);
});

test('T04: a wrong key or website is refused', async () => {
  const { publicKey } = await newProject();
  for (const key of ['', 'pk_unknown', `${publicKey}x`, 'x'.repeat(5000), '\0']) {
    const reply = await send(key);
    expect([reply.status, reply.body]).toEqual([
      401,
      { error: 'This project key does not exist', code: 'invalid_key' },
    ]);
  }
  for (const origin of [
    'https://evil.test',
    'http://shop.test',
    'https://shop.test:8443',
    'https://shop.test.evil.test',
    'null',
    null,
  ]) {
    const reply = await send(publicKey, { origin });
    expect([origin, reply.status]).toEqual([origin, 403]);
    expect(reply.body).toMatchObject({ code: 'origin_not_allowed' });
  }
  const { publicKey: emptyList } = await newProject([]);
  expect((await send(emptyList)).status).toBe(403);
});

test('a repeated key in the address is refused and does not crash', async () => {
  const { publicKey } = await newProject();
  const reply = await request(app)
    .post(`/ingest/v1/batch?key=${publicKey}&key=${publicKey}`)
    .set('Origin', website);
  expect(reply.status).toBe(401);
});

test('a replaced key and a removed website are refused from the next request on', async () => {
  const { id, publicKey } = await newProject();
  expect((await send(publicKey)).status).toBe(202);
  await prisma.project.update({ where: { id }, data: { allowedOrigins: ['https://new.test'] } });
  expect((await send(publicKey)).status).toBe(403);
  await prisma.project.update({ where: { id }, data: { publicKey: `pk_${randomUUID()}` } });
  expect((await send(publicKey)).status).toBe(401);
});

test('T05: too many requests from one address get a 429', async () => {
  const to = buildApp({ perAddressPerMinute: 3 });
  const { publicKey } = await newProject();
  // Wrong keys count too, so nobody can search for keys quickly.
  for (const key of ['pk_a', 'pk_b', publicKey]) await send(key, { to });
  const reply = await send(publicKey, { to });
  expect(reply.status).toBe(429);
  expect(Number(reply.headers['retry-after'])).toBeGreaterThan(0);
});

test('one busy project does not use up the limit of another', async () => {
  const to = buildApp({ perProjectPerMinute: 2 });
  const [busy, quiet] = await Promise.all([newProject(), newProject()]);
  const statuses = [];
  for (let i = 0; i < 3; i++) statuses.push((await send(busy.publicKey, { to })).status);
  expect(statuses).toEqual([202, 202, 429]);
  expect((await send(quiet.publicKey, { to })).status).toBe(202);
});

test('strangers cannot use up the limit of a project', async () => {
  const to = buildApp({ perProjectPerMinute: 1 });
  const { publicKey } = await newProject();
  for (let i = 0; i < 3; i++) await send(publicKey, { to, origin: 'https://evil.test' });
  expect((await send(publicKey, { to })).status).toBe(202);
});

test('the daily limit counts bytes, also of broken batches, for each project', async () => {
  const to = buildApp({ bytesPerProjectPerDay: 1000 });
  const [busy, quiet] = await Promise.all([newProject(), newProject()]);
  expect((await send(busy.publicKey, { to, body: randomBytes(600) })).status).toBe(400);
  expect((await send(busy.publicKey, { to, body: randomBytes(600) })).status).toBe(400);
  const reply = await send(busy.publicKey, { to });
  // 403 and not 429, because the SDK tries again after a 429.
  expect(reply.status).toBe(403);
  expect(reply.body).toMatchObject({ code: 'daily_limit' });
  expect((await send(quiet.publicKey, { to })).status).toBe(202);

  expect(await usage.getToday(busy.id)).toEqual({ bytes: 1200, rows: 2 });
  for (const key of await redis.keys(`test:${runId}:${busy.id}:*`)) {
    expect(await redis.ttl(key)).toBeGreaterThan(0);
  }
});

test('the daily limit counts batches and errors too, because tiny ones can fill the database', async () => {
  const to = buildApp({ rowsPerProjectPerDay: 5 });
  const [busy, quiet] = await Promise.all([newProject(), newProject()]);
  const error = { type: 'Error', message: 'x', stack: '', at: Date.now() };
  const withErrors = gzipSync(JSON.stringify({ ...batch(), errors: [error, error, error] }));
  expect((await send(busy.publicKey, { to, body: withErrors })).status).toBe(202);
  expect((await send(busy.publicKey, { to })).status).toBe(202);
  expect(await usage.getToday(busy.id)).toMatchObject({ rows: 5 });

  const reply = await send(busy.publicKey, { to });
  expect(reply.status).toBe(403);
  expect(reply.body).toMatchObject({ code: 'daily_limit' });
  expect((await send(quiet.publicKey, { to })).status).toBe(202);
});

test('small requests that unzip into a lot of work are limited for each project', async () => {
  const small = () => gzipSync(JSON.stringify({ ...batch(), padding: 'x'.repeat(100_000) }));
  expect(small().length).toBeLessThan(1000);
  const to = buildApp({ unzippedBytesPerProjectPerMinute: 350_000 });
  const [busy, quiet] = await Promise.all([newProject(), newProject()]);
  const statuses = [];
  for (let i = 0; i < 4; i++)
    statuses.push((await send(busy.publicKey, { to, body: small() })).status);
  expect(statuses).toEqual([202, 202, 202, 429]);
  expect((await send(quiet.publicKey, { to, body: small() })).status).toBe(202);
});

test('T06: a gzip bomb and a huge body get a 413, and the server still works', async () => {
  const { publicKey } = await newProject();
  const bomb = gzipSync(Buffer.alloc(100 * 1024 * 1024));
  const bombs = await Promise.all(Array.from({ length: 5 }, () => send(publicKey, { body: bomb })));
  expect(bombs.map((reply) => reply.status)).toEqual([413, 413, 413, 413, 413]);
  expect(bombs[0]!.body).toMatchObject({ code: 'too_large' });
  const huge = await send(publicKey, { body: randomBytes(MAX_BODY_BYTES + 1) });
  expect(huge.status).toBe(413);
  expect((await send(publicKey)).status).toBe(202);
});

test('a compression header cannot be used to avoid the size cap', async () => {
  const { publicKey } = await newProject();
  const reply = await request(app)
    .post('/ingest/v1/batch')
    .query({ key: publicKey })
    .set({ Origin: website, 'Content-Encoding': 'gzip', 'Content-Type': 'text/plain' })
    .send(gzipSync(Buffer.alloc(50 * 1024 * 1024)));
  expect(reply.status).toBe(415);
});

test('websites can read every answer, and cookies are never allowed', async () => {
  const limited = buildApp({ perAddressPerMinute: 0 });
  const { publicKey } = await newProject();
  const replies = await Promise.all([
    send(publicKey),
    send('pk_wrong'),
    send(publicKey, { origin: 'https://evil.test' }),
    send(publicKey, { body: Buffer.from('broken') }),
    send(publicKey, { body: randomBytes(MAX_BODY_BYTES + 1) }),
    send(publicKey, { to: limited }),
  ]);
  expect(replies.map((reply) => reply.status)).toEqual([202, 401, 403, 400, 413, 429]);
  for (const { headers } of replies) {
    expect(headers['access-control-allow-origin']).toBe('*');
    expect(headers['access-control-allow-credentials']).toBeUndefined();
  }
  const dashboard = await request(app).get('/api/projects').set('Origin', website);
  expect(dashboard.headers['access-control-allow-origin']).toBe(env.WEB_ORIGIN);
});

test('errors are handed to the worker, and only if there are any', async () => {
  const { id, publicKey } = await newProject();
  const error = { type: 'TypeError', message: 'x', stack: '', at: Date.now() };
  const withError = { ...batch(), errors: [error] };
  await send(publicKey, { body: gzipSync(JSON.stringify(withError)) });
  await send(publicKey);
  expect(queued.filter((job) => job.projectId === id)).toEqual([
    {
      projectId: id,
      sessionId: withError.sessionId,
      seq: 0,
      errors: [error],
      receivedAt: expect.any(String) as string,
    },
  ]);
});

test('if the queue fails after saving, the next attempt still delivers the errors', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const { id, publicKey } = await newProject();
  const broken = buildApp({}, redis, () => Promise.reject(new Error('queue is down')));
  const error = { type: 'TypeError', message: 'x', stack: '', at: Date.now() };
  const body = gzipSync(JSON.stringify({ ...batch(), errors: [error] }));
  expect((await send(publicKey, { to: broken, body })).status).toBe(500);
  expect((await send(publicKey, { body })).status).toBe(202);
  expect(queued.filter((job) => job.projectId === id)).toHaveLength(1);
});

test('the same batch waits in the real queue only once', async () => {
  const { queueErrors, close } = createErrorQueue(redis, `test-${runId}`);
  const job = {
    projectId: randomUUID(),
    sessionId: randomUUID(),
    seq: 0,
    receivedAt: new Date().toISOString(),
    errors: [{ type: 'x', message: 'x', stack: '', at: 1 }],
  };
  await Promise.all([queueErrors(job), queueErrors(job), queueErrors({ ...job, seq: 1 })]);
  expect(await redis.llen(`bull:test-${runId}:wait`)).toBe(2);
  await close();
  await redis.del(await redis.keys(`bull:test-${runId}:*`));
});

test('refused batches are never logged', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { publicKey } = await newProject();
  await send(publicKey, { body: Buffer.from('{"private":'), gzip: false });
  await send(publicKey, { body: Buffer.from('{"private":"x"}'), gzip: false });
  await send(publicKey, { body: randomBytes(MAX_BODY_BYTES + 1) });
  expect(log).not.toHaveBeenCalled();
});

test('without Redis nothing is accepted, and the answer lets the SDK try again', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const broken = new Redis('redis://localhost:1', {
    maxRetriesPerRequest: 0,
    retryStrategy: () => 50,
  });
  broken.on('error', () => {});
  const { publicKey } = await newProject();
  const reply = await send(publicKey, { to: buildApp({}, broken) });
  broken.disconnect();
  expect(reply.status).toBe(500);
  expect(reply.headers['access-control-allow-origin']).toBe('*');
  expect(JSON.stringify(log.mock.calls)).not.toContain(publicKey);
});

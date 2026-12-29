import type { PrismaClient } from '@bugreplay/db';
import type { ChunkStorage } from '@bugreplay/storage';
import { MemoryStore } from 'express-rate-limit';
import request from 'supertest';
import { expect, test } from 'vitest';
import { createApp } from './app.ts';
import type { HealthChecks } from './modules/health/health.service.ts';
import type { IngestUsage } from './modules/ingest/ingest-usage.ts';

const up = () => Promise.resolve();
const down = () => Promise.reject(new Error('connection refused at 10.0.0.5'));

function appWith(checks: Partial<HealthChecks> = {}, trustProxyHops = 0) {
  return createApp({
    webOrigin: 'http://localhost:5173',
    trustProxyHops,
    jwtSecret: 'a-test-secret-with-at-least-32-characters',
    // These tests never reach the database.
    prisma: {} as PrismaClient,
    bcryptCost: 4,
    limiterStore: () => new MemoryStore(),
    // These tests never send recordings.
    ingestUsage: {} as IngestUsage,
    storage: {} as ChunkStorage,
    queueErrors: () => Promise.resolve(),
    queueDeletion: () => Promise.resolve(),
    healthChecks: { database: up, redis: up, storage: up, ...checks },
  });
}

test('health is 200 when every service responds', async () => {
  const response = await request(appWith()).get('/health');
  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    status: 'ok',
    checks: { database: 'up', redis: 'up', storage: 'up' },
  });
});

test.each(['database', 'redis', 'storage'] as const)(
  'health is 503 when %s is down, without leaking the reason',
  async (service) => {
    const response = await request(appWith({ [service]: down })).get('/health');
    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({ status: 'unavailable', checks: { [service]: 'down' } });
    expect(response.text).not.toContain('10.0.0.5');
  },
);

test('CORS always names the dashboard, never the calling site', async () => {
  const response = await request(appWith()).get('/health').set('Origin', 'https://evil.test');
  expect(response.headers['access-control-allow-origin']).toBe('http://localhost:5173');
});

test('unknown paths return a JSON 404', async () => {
  const response = await request(appWith()).get('/nope');
  expect(response.status).toBe(404);
  expect(response.body).toEqual({ error: 'Not found' });
});

/** Uses up the limit of one visitor and returns the status that a second visitor gets. */
async function secondVisitor(trustProxyHops: number): Promise<number> {
  const app = appWith({}, trustProxyHops);
  const ask = (address: string) =>
    request(app).get('/api/shared/chunks?after=x').set('X-Forwarded-For', address);
  for (let i = 0; i < 300; i++) await ask('203.0.113.1');
  expect((await ask('203.0.113.1')).status).toBe(429);
  return (await ask('203.0.113.2')).status;
}

test('behind a proxy, every visitor has their own limit', async () => {
  // 400 means that the request was read, and not refused by the limit.
  expect(await secondVisitor(1)).toBe(400);
});

test('without a proxy, nobody can get a new limit by inventing an address', async () => {
  expect(await secondVisitor(0)).toBe(429);
});

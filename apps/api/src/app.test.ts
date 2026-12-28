import { MemoryStore } from 'express-rate-limit';
import request from 'supertest';
import { expect, test } from 'vitest';
import { createApp } from './app.ts';
import { createAccessTokens } from './modules/auth/access-token.ts';
import type { AuthService } from './modules/auth/auth.service.ts';
import type { HealthChecks } from './modules/health/health.service.ts';

const up = () => Promise.resolve();
const down = () => Promise.reject(new Error('connection refused at 10.0.0.5'));

function appWith(checks: Partial<HealthChecks> = {}) {
  return createApp({
    webOrigin: 'http://localhost:5173',
    // These tests never reach the auth service.
    authService: {} as AuthService,
    accessTokens: createAccessTokens('a-test-secret-with-at-least-32-characters'),
    limiterStore: () => new MemoryStore(),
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

import type { PrismaClient } from '@bugreplay/db';
import type { ChunkStorage } from '@bugreplay/storage';
import { MemoryStore } from 'express-rate-limit';
import request from 'supertest';
import { expect, test } from 'vitest';
import { createApp } from './app.ts';
import type { IngestUsage } from './modules/ingest/ingest-usage.ts';

// Nothing here may reach the database: a route that forgot its check would fail with a 500.
const app = createApp({
  webOrigin: 'http://localhost:5173',
  jwtSecret: 'a-test-secret-with-at-least-32-characters',
  prisma: {} as PrismaClient,
  storage: {} as ChunkStorage,
  ingestUsage: {} as IngestUsage,
  bcryptCost: 4,
  demoProjectKey: 'pk_demo',
  limiterStore: () => new MemoryStore(),
  queueErrors: () => Promise.resolve(),
  queueDeletion: () => Promise.resolve(),
  queuePasswordEmail: () => Promise.resolve(),
  healthChecks: {
    database: () => Promise.resolve(),
    redis: () => Promise.resolve(),
    storage: () => Promise.resolve(),
  },
});

/** Each has its own protection, with tests of its own. */
const withoutLogin = [
  'GET /health',
  'POST /ingest/v1/batch',
  'POST /api/auth/register',
  'POST /api/auth/login',
  'POST /api/auth/refresh',
  'POST /api/auth/logout',
  'POST /api/auth/password/forgot',
  'POST /api/auth/password/reset',
  'GET /api/shared',
  'GET /api/shared/chunks',
  'POST /api/demo/replay',
];
const withLogin = [
  'GET /api/auth/me',
  'POST /api/auth/password',
  'GET /api/projects',
  'POST /api/projects',
  'GET /api/projects/1',
  'PATCH /api/projects/1',
  'DELETE /api/projects/1',
  'GET /api/projects/1/overview',
  'PATCH /api/projects/1/alerts',
  'POST /api/projects/1/rotate-key',
  'POST /api/projects/1/members',
  'DELETE /api/projects/1/members/1',
  'GET /api/projects/1/sessions',
  'GET /api/projects/1/errors',
  'GET /api/sessions/1',
  'DELETE /api/sessions/1',
  'GET /api/sessions/1/chunks',
  'POST /api/sessions/1/share',
  'DELETE /api/sessions/1/share',
  'GET /api/errors/1',
  'PATCH /api/errors/1',
];

interface Layer {
  route?: { stack: { method: string }[] };
  handle: { stack?: Layer[] };
}
const countRoutes = (layers: Layer[]): number =>
  layers.reduce((sum, { route, handle }) => {
    if (route) return sum + new Set(route.stack.map(({ method }) => method)).size;
    return sum + countRoutes(handle.stack ?? []);
  }, 0);

test('this file knows every route, so a new one must be added to a list above', () => {
  const { stack } = app.router as unknown as { stack: Layer[] };
  expect(countRoutes(stack)).toBe(withoutLogin.length + withLogin.length);
});

test.each(withLogin)('%s refuses people who are not logged in', async (route) => {
  const [method, path] = route.split(' ') as [string, string];
  const call = () =>
    request(app)
      [method.toLowerCase() as 'get' | 'post' | 'patch' | 'delete'](path)
      .set('Origin', 'http://localhost:5173');
  const answers = [
    await call(),
    await call().set('Authorization', 'Bearer made.up.token'),
    // The secret of a sharing link is not a login.
    await call().set('Authorization', 'Share abcdefghijklmnopqrstuvwxyz'),
    await call().set('Cookie', 'bugreplay_refresh=abc'),
  ];
  expect(answers.map(({ status }) => status)).toEqual([401, 401, 401, 401]);
  expect(answers[0]!.body).toEqual({ error: 'Please log in', code: 'not_authenticated' });
});

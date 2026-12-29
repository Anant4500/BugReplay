import { randomUUID } from 'node:crypto';
import { createPrismaClient, type PrismaClient } from '@bugreplay/db';
import { authResponseSchema } from '@bugreplay/shared';
import type { ChunkStorage } from '@bugreplay/storage';
import { Redis } from 'ioredis';
import request from 'supertest';
import { afterAll, afterEach, expect, test, vi } from 'vitest';
import { createApp } from '../../app.ts';
import { loadApiEnv } from '../../env.ts';
import { redisLimiterStore } from '../../middleware/rate-limit.ts';
import { REFRESH_COOKIE } from './auth.route.ts';
import type { IngestUsage } from '../ingest/ingest-usage.ts';

const env = loadApiEnv();
const prisma = createPrismaClient(env.DATABASE_URL);
const redis = new Redis(env.REDIS_URL);
const runId = randomUUID();
const password = 'correct horse battery';

/** Each app gets its own rate limit counters, so tests do not affect each other. */
function buildApp(client: PrismaClient = prisma, registrationEmails?: string[]) {
  const up = () => Promise.resolve();
  return createApp({
    webOrigin: env.WEB_ORIGIN,
    healthChecks: { database: up, redis: up, storage: up },
    jwtSecret: env.JWT_ACCESS_SECRET,
    prisma: client,
    registrationEmails,
    bcryptCost: 4,
    limiterStore: redisLimiterStore(redis, `test:${runId}:${randomUUID()}`),
    // These tests never send recordings.
    ingestUsage: {} as IngestUsage,
    storage: {} as ChunkStorage,
    queueErrors: () => Promise.resolve(),
    queueDeletion: () => Promise.resolve(),
  });
}

const app = buildApp();
const newEmail = () => `${randomUUID()}@${runId}.test`;

function post(path: string, options: { body?: object; token?: string; to?: typeof app } = {}) {
  const call = request(options.to ?? app)
    .post(`/api/auth/${path}`)
    .set('Origin', env.WEB_ORIGIN);
  if (options.token) call.set('Cookie', `${REFRESH_COOKIE}=${options.token}`);
  return call.send(options.body);
}

type Reply = Awaited<ReturnType<typeof post>>;

const setCookie = (reply: Reply) => (reply.headers['set-cookie'] as unknown as string[])[0]!;
const tokenFrom = (reply: Reply) => /=([^;]*)/.exec(setCookie(reply))![1]!;

async function register(email = newEmail()) {
  const reply = await post('register', { body: { email, password } });
  expect(reply.status).toBe(201);
  return { email, token: tokenFrom(reply), ...authResponseSchema.parse(reply.body) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { endsWith: `@${runId}.test` } } });
  const keys = await redis.keys(`test:${runId}:*`);
  if (keys.length > 0) await redis.del(keys);
  redis.disconnect();
  await prisma.$disconnect();
});

test('registering logs the user in and returns no secrets', async () => {
  const email = newEmail();
  const reply = await post('register', { body: { email: ` ${email.toUpperCase()} `, password } });
  expect(reply.status).toBe(201);
  expect(Object.keys(reply.body as object).sort()).toEqual(['accessToken', 'user']);
  expect(authResponseSchema.parse(reply.body).user.email).toBe(email);
  expect(reply.text).not.toContain(tokenFrom(reply));
  expect(reply.headers['cache-control']).toBe('no-store');

  const cookie = setCookie(reply);
  for (const part of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/api/auth']) {
    expect(cookie).toContain(part);
  }
});

test('the database holds hashes, not the password or the token', async () => {
  const { user, token } = await register();
  const saved = await prisma.user.findUniqueOrThrow({
    where: { id: user.id },
    include: { refreshTokens: true },
  });
  expect(saved.passwordHash).toMatch(/^\$2b\$/);
  expect(JSON.stringify(saved)).not.toContain(password);
  expect(JSON.stringify(saved)).not.toContain(token.split('.')[1]);
});

test('an email can register once, even with different capitals or at the same moment', async () => {
  const { email } = await register();
  const again = await post('register', { body: { email: email.toUpperCase(), password } });
  expect(again.status).toBe(409);
  expect(again.body).toMatchObject({ code: 'email_taken' });

  const body = { email: newEmail(), password };
  const replies = await Promise.all([post('register', { body }), post('register', { body })]);
  expect(replies.map((reply) => reply.status).sort()).toEqual([201, 409]);
});

test('invalid input names each field', async () => {
  const reply = await post('register', { body: { email: 'nope', password: 'short' } });
  expect(reply.status).toBe(400);
  expect(Object.keys((reply.body as { fields: object }).fields).sort()).toEqual([
    'email',
    'password',
  ]);
  expect((await post('login')).status).toBe(400);
});

test('broken or huge JSON is refused and never logged', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const send = (body: string) =>
    request(app).post('/api/auth/login').set('Origin', env.WEB_ORIGIN).type('json').send(body);
  expect((await send(`{"password":"${password}"`)).status).toBe(400);
  expect((await send(JSON.stringify({ password: 'x'.repeat(20_000) }))).status).toBe(413);
  expect(log).not.toHaveBeenCalled();
});

test('a wrong password and an unknown email give the same answer', async () => {
  const { email } = await register();
  const wrong = await post('login', { body: { email, password: 'wrong password' } });
  const unknown = await post('login', { body: { email: newEmail(), password } });
  expect(wrong.status).toBe(401);
  expect(unknown.status).toBe(401);
  expect(unknown.body).toEqual(wrong.body);
});

test('/me needs a valid access token, and the cookie alone is not enough', async () => {
  const { user, accessToken, token } = await register();
  const me = () => request(app).get('/api/auth/me');
  const ok = await me().set('Authorization', `Bearer ${accessToken}`);
  expect(ok.status).toBe(200);
  expect(ok.body).toEqual(user);

  expect((await me()).status).toBe(401);
  expect((await me().set('Authorization', `Bearer ${accessToken}x`)).status).toBe(401);
  expect((await me().set('Cookie', `${REFRESH_COOKIE}=${token}`)).status).toBe(401);

  await prisma.user.delete({ where: { id: user.id } });
  expect((await me().set('Authorization', `Bearer ${accessToken}`)).status).toBe(401);
});

test('refreshing swaps the token for a new one that works', async () => {
  const { user, token } = await register();
  const first = await post('refresh', { token });
  expect(first.status).toBe(200);
  expect(authResponseSchema.parse(first.body).user).toEqual(user);
  expect(tokenFrom(first)).not.toBe(token);
  expect((await post('refresh', { token: tokenFrom(first) })).status).toBe(200);
});

test('T11: reusing an old refresh token is rejected and ends that login', async () => {
  const { token } = await register();
  const newest = tokenFrom(await post('refresh', { token }));

  const reused = await post('refresh', { token });
  expect(reused.status).toBe(401);
  expect(setCookie(reused)).toContain('Expires=Thu, 01 Jan 1970');
  expect((await post('refresh', { token: newest })).status).toBe(401);
});

test('when one token is used twice at the same moment, only one request succeeds', async () => {
  const { token } = await register();
  const replies = await Promise.all([post('refresh', { token }), post('refresh', { token })]);
  expect(replies.map((reply) => reply.status).sort()).toEqual([200, 401]);
});

test('expired, missing and made-up refresh tokens are rejected', async () => {
  const { user, token } = await register();
  await prisma.refreshToken.updateMany({
    where: { userId: user.id },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  expect((await post('refresh', { token })).status).toBe(401);
  expect((await post('refresh')).status).toBe(401);
  for (const made of ['nonsense', `${randomUUID()}.secret`, `${randomUUID()}.`, '%00.%00']) {
    expect((await post('refresh', { token: made })).status).toBe(401);
  }
});

test('logging out ends this login but not another device', async () => {
  const { email, token: laptop } = await register();
  const phone = tokenFrom(await post('login', { body: { email, password } }));

  const reply = await post('logout', { token: laptop });
  expect(reply.status).toBe(204);
  expect(setCookie(reply)).toContain('Expires=Thu, 01 Jan 1970');
  expect((await post('refresh', { token: laptop })).status).toBe(401);
  expect((await post('refresh', { token: phone })).status).toBe(200);
  expect((await post('logout')).status).toBe(204);
});

test('other websites are refused, and do not affect the login', async () => {
  const { token } = await register();
  for (const path of ['register', 'login', 'refresh', 'logout']) {
    for (const origin of ['https://evil.test', 'null', undefined]) {
      const call = request(app)
        .post(`/api/auth/${path}`)
        .set('Cookie', `${REFRESH_COOKIE}=${token}`);
      if (origin) call.set('Origin', origin);
      expect((await call.send({ email: newEmail(), password })).status).toBe(403);
    }
  }
  expect((await post('refresh', { token })).status).toBe(200);
});

test('ten failed logins block that account, and other accounts still work', async () => {
  const { email } = await register();
  const other = await register();
  const to = buildApp();
  const attempt = (account: string, value: string) =>
    post('login', { to, body: { email: account, password: value } });

  // Successful logins do not count.
  for (let i = 0; i < 3; i++) expect((await attempt(email, password)).status).toBe(200);
  for (let i = 0; i < 10; i++) expect((await attempt(email, 'wrong password')).status).toBe(401);

  // Changing the capitals does not give extra attempts.
  const blocked = await attempt(email.toUpperCase(), password);
  expect(blocked.status).toBe(429);
  expect(blocked.body).toMatchObject({ code: 'rate_limited' });
  expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  expect((await attempt(other.email, password)).status).toBe(200);
});

test('registration and refresh are limited too', async () => {
  const to = buildApp();
  const register = await Promise.all(
    Array.from({ length: 21 }, () => post('register', { to, body: {} })),
  );
  expect(register.filter((reply) => reply.status === 429)).toHaveLength(1);
  const refresh = await Promise.all(Array.from({ length: 301 }, () => post('refresh', { to })));
  expect(refresh.filter((reply) => reply.status === 429)).toHaveLength(1);
});

test('a database failure gives a general answer, keeps the cookie and logs no secrets', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { token } = await register();
  const broken = createPrismaClient('postgresql://user:db-password@localhost:1/none');
  const to = buildApp(broken);
  const email = newEmail();

  const registered = await post('register', { to, body: { email, password } });
  const refreshed = await post('refresh', { to, token });
  await broken.$disconnect();

  for (const reply of [registered, refreshed]) {
    expect(reply.status).toBe(500);
    expect(reply.body).toEqual({ error: 'Internal server error' });
    expect(reply.headers['set-cookie']).toBeUndefined();
  }
  const logged = JSON.stringify(log.mock.calls);
  expect(log).toHaveBeenCalledTimes(2);
  for (const secret of [password, token, email, '$2b$', 'db-password']) {
    expect(logged).not.toContain(secret);
  }
});

test('with a list of invited people, nobody else can create an account', async () => {
  const [invited, other] = [newEmail(), newEmail()];
  const to = buildApp(prisma, [invited]);
  const refused = await post('register', { body: { email: other, password }, to });
  expect(refused.status).toBe(403);
  expect(refused.body).toMatchObject({ code: 'registration_closed' });
  expect(await prisma.user.count({ where: { email: other } })).toBe(0);
  expect((await post('register', { body: { email: invited, password }, to })).status).toBe(201);
});

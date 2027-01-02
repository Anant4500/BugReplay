import { randomUUID } from 'node:crypto';
import { createPasswordLink, createPrismaClient, hashLinkToken } from '@bugreplay/db';
import { authResponseSchema, type PasswordEmailJob } from '@bugreplay/shared';
import type { ChunkStorage } from '@bugreplay/storage';
import { MemoryStore } from 'express-rate-limit';
import request from 'supertest';
import { afterAll, expect, test } from 'vitest';
import { createApp } from '../../app.ts';
import { loadApiEnv } from '../../env.ts';
import type { IngestUsage } from '../ingest/ingest-usage.ts';
import { REFRESH_COOKIE } from './auth.route.ts';
import { invite } from './invite.ts';

const env = loadApiEnv();
const prisma = createPrismaClient(env.DATABASE_URL);
const runId = randomUUID();
const [oldPassword, newPassword] = ['correct horse battery', 'staple correct horse'];
const jobs: PasswordEmailJob[] = [];

function buildApp(isRegistrationOpen = true) {
  // Each limiter needs counters of its own.
  const up = () => Promise.resolve();
  return createApp({
    webOrigin: env.WEB_ORIGIN,
    jwtSecret: env.JWT_ACCESS_SECRET,
    prisma,
    bcryptCost: 4,
    isRegistrationOpen,
    healthChecks: { database: up, redis: up, storage: up },
    limiterStore: () => new MemoryStore(),
    ingestUsage: {} as IngestUsage,
    storage: {} as ChunkStorage,
    queueErrors: up,
    queueDeletion: up,
    queuePasswordEmail: (job) => Promise.resolve(void jobs.push(job)),
  });
}
let app = buildApp();

const newEmail = () => `${randomUUID()}@${runId}.test`;

function post(path: string, body: object, login: { access?: string; cookie?: string } = {}) {
  const call = request(app).post(`/api/auth/${path}`).set('Origin', env.WEB_ORIGIN);
  if (login.access) call.set('Authorization', `Bearer ${login.access}`);
  if (login.cookie) call.set('Cookie', `${REFRESH_COOKIE}=${login.cookie}`);
  return call.send(body);
}
type Reply = Awaited<ReturnType<typeof post>>;
const cookieOf = (reply: Reply) =>
  /=([^;]*)/.exec((reply.headers['set-cookie'] as unknown as string[])[0]!)![1]!;

async function register() {
  const email = newEmail();
  const reply = await post('register', { email, password: oldPassword });
  const { accessToken, user } = authResponseSchema.parse(reply.body);
  return { email, id: user.id, access: accessToken, cookie: cookieOf(reply) };
}
const loginStatus = async (email: string, password: string) =>
  (await post('login', { email, password })).status;

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { endsWith: `@${runId}.test` } } });
  await prisma.$disconnect();
});

test('changing the password needs the current one, and logs out every other device', async () => {
  const user = await register();
  const phone = cookieOf(await post('login', { email: user.email, password: oldPassword }));
  await createPasswordLink(prisma, user.id, 60_000);

  const wrong = await post('password', { currentPassword: 'x', newPassword }, user);
  expect(wrong.status).toBe(400);
  expect(wrong.body).toMatchObject({
    code: 'wrong_password',
    fields: { currentPassword: 'This is not your current password' },
  });
  expect(wrong.headers['set-cookie']).toBeUndefined();

  const reply = await post('password', { currentPassword: oldPassword, newPassword }, user);
  expect(reply.status).toBe(200);
  expect(await loginStatus(user.email, oldPassword)).toBe(401);
  expect(await loginStatus(user.email, newPassword)).toBe(200);
  expect((await post('refresh', {}, { cookie: phone })).status).toBe(401);
  expect((await post('refresh', {}, { cookie: user.cookie })).status).toBe(401);
  // This device got a new login, and an old link cannot change the password again.
  expect((await post('refresh', {}, { cookie: cookieOf(reply) })).status).toBe(200);
  expect(await prisma.passwordLink.count({ where: { userId: user.id } })).toBe(0);
});

test('the cookie alone cannot change a password, and weak ones are refused', async () => {
  const user = await register();
  const change = { currentPassword: oldPassword, newPassword };
  expect((await post('password', change, { cookie: user.cookie })).status).toBe(401);
  const weak = await post('password', { ...change, newPassword: 'short' }, user);
  expect(weak.status).toBe(400);
  expect(weak.body).toMatchObject({ fields: { newPassword: 'Use at least 10 characters' } });
  expect(await loginStatus(user.email, oldPassword)).toBe(200);
});

test('a link sets a new password once, and ends every login', async () => {
  const user = await register();
  const token = await createPasswordLink(prisma, user.id, 60_000);
  const reply = await post('password/reset', { token, password: newPassword });
  expect(reply.status).toBe(200);
  expect(authResponseSchema.parse(reply.body).user).toEqual({ id: user.id, email: user.email });
  expect(await loginStatus(user.email, newPassword)).toBe(200);
  expect(await loginStatus(user.email, oldPassword)).toBe(401);
  expect((await post('refresh', {}, { cookie: user.cookie })).status).toBe(401);

  const again = await post('password/reset', { token, password: 'another password' });
  expect(again.status).toBe(400);
  expect(again.body).toMatchObject({ code: 'link_expired' });
  expect(await loginStatus(user.email, newPassword)).toBe(200);
});

test('expired, replaced and made-up links all get the same refusal', async () => {
  const user = await register();
  const expired = await createPasswordLink(prisma, user.id, -1);
  const answers = [await post('password/reset', { token: expired, password: newPassword })];
  const replaced = await createPasswordLink(prisma, user.id, 60_000);
  await createPasswordLink(prisma, user.id, 60_000);
  for (const token of [replaced, 'made-up', '', hashLinkToken(replaced)]) {
    answers.push(await post('password/reset', { token, password: newPassword }));
  }
  expect(new Set(answers.map(({ text }) => text)).size).toBe(1);
  expect(answers.map(({ status }) => status)).toEqual([400, 400, 400, 400, 400]);
  expect(await loginStatus(user.email, oldPassword)).toBe(200);
});

test('if one link is used twice at the same moment, only one password is set', async () => {
  const user = await register();
  const token = await createPasswordLink(prisma, user.id, 60_000);
  const passwords = Array.from({ length: 6 }, (_, i) => `new password ${i}`);
  const replies = await Promise.all(
    passwords.map((password) => post('password/reset', { token, password })),
  );
  expect(replies.filter(({ status }) => status === 200)).toHaveLength(1);
  const winner = passwords[replies.findIndex(({ status }) => status === 200)]!;
  expect(await loginStatus(user.email, winner)).toBe(200);
});

test('the database keeps only a hash of a link', async () => {
  const user = await register();
  const token = await createPasswordLink(prisma, user.id, 60_000);
  const row = await prisma.passwordLink.findUniqueOrThrow({ where: { userId: user.id } });
  expect(JSON.stringify(row)).not.toContain(token);
  expect(row.tokenHash).toBe(hashLinkToken(token));
});

test('"forgot password" gives the same answer for every email, and is limited', async () => {
  app = buildApp();
  const user = await register();
  const unknown = newEmail();
  const answers = await Promise.all(
    [user.email, unknown].map((email) => post('password/forgot', { email })),
  );
  expect(answers.map(({ status, text }) => [status, text])).toEqual([
    [202, ''],
    [202, ''],
  ]);
  expect(jobs.slice(-2).map(({ email }) => email)).toEqual(
    expect.arrayContaining([user.email, unknown]),
  );

  const statuses = [];
  for (let i = 0; i < 5; i++) {
    statuses.push((await post('password/forgot', { email: user.email })).status);
  }
  expect(statuses).toEqual([202, 202, 202, 202, 429]);
});

test('guessing the current password is limited', async () => {
  app = buildApp();
  const user = await register();
  const statuses = [];
  for (let i = 0; i < 11; i++) {
    const guess = { currentPassword: `guess ${i}`, newPassword };
    statuses.push((await post('password', guess, user)).status);
  }
  expect(statuses).toEqual([...Array<number>(10).fill(400), 429]);
});

test('with closed registration, only an invitation creates an account', async () => {
  app = buildApp(false);
  const email = newEmail();
  const refused = await post('register', { email, password: oldPassword });
  expect(refused.status).toBe(403);
  expect(refused.body).toMatchObject({ code: 'registration_closed' });
  expect(await prisma.user.count({ where: { email } })).toBe(0);

  const first = await invite(prisma, email, 4);
  expect(first.isNew).toBe(true);
  // Knowing the email is not enough, neither to log in nor to register.
  expect(await loginStatus(email, oldPassword)).toBe(401);
  expect((await post('register', { email, password: oldPassword })).status).toBe(403);
  const reply = await post('password/reset', { token: first.token, password: newPassword });
  expect(reply.status).toBe(200);
  expect(await loginStatus(email, newPassword)).toBe(200);

  // Again, for the same account.
  expect((await invite(prisma, email, 4)).isNew).toBe(false);
  expect(await prisma.user.count({ where: { email } })).toBe(1);
});

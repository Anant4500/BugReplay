import { randomUUID } from 'node:crypto';
import { createPrismaClient } from '@bugreplay/db';
import {
  MAX_OWNED_PROJECTS,
  projectListSchema,
  projectSchema,
  type Project,
} from '@bugreplay/shared';
import type { ChunkStorage } from '@bugreplay/storage';
import { MemoryStore } from 'express-rate-limit';
import request from 'supertest';
import { afterAll, expect, test } from 'vitest';
import { createApp } from '../../app.ts';
import { loadApiEnv } from '../../env.ts';
import { createAccessTokens } from '../auth/access-token.ts';
import type { IngestUsage } from '../ingest/ingest-usage.ts';

const env = loadApiEnv();
const prisma = createPrismaClient(env.DATABASE_URL);
const accessTokens = createAccessTokens(env.JWT_ACCESS_SECRET);
const domain = `${randomUUID()}.test`;
const up = () => Promise.resolve();

const app = createApp({
  webOrigin: env.WEB_ORIGIN,
  jwtSecret: env.JWT_ACCESS_SECRET,
  prisma,
  bcryptCost: 4,
  healthChecks: { database: up, redis: up, storage: up },
  limiterStore: () => new MemoryStore(),
  // These tests never send recordings.
  ingestUsage: {} as IngestUsage,
  storage: {} as ChunkStorage,
  queueErrors: () => Promise.resolve(),
  queueDeletion: () => Promise.resolve(),
  queuePasswordEmail: () => Promise.resolve(),
});

type Method = 'get' | 'post' | 'patch' | 'delete';
type TestUser = Awaited<ReturnType<typeof newUser>>;

async function newUser() {
  const { id, email } = await prisma.user.create({
    data: { email: `${randomUUID()}@${domain}`, passwordHash: 'not-used' },
  });
  const token = accessTokens.sign(id);
  const call = (method: Method, path = '', body?: object) =>
    request(app)[method](`/api/projects${path}`).set('Authorization', `Bearer ${token}`).send(body);
  return { id, email, call };
}

async function newProject(owner: TestUser, name = 'My shop'): Promise<Project> {
  const reply = await owner.call('post', '', { name });
  expect(reply.status).toBe(201);
  return projectSchema.parse(reply.body);
}

/** An owner with a project, one member, and a stranger. */
async function team() {
  const [owner, member, stranger] = await Promise.all([newUser(), newUser(), newUser()]);
  const { id, publicKey } = await newProject(owner);
  const added = await owner.call('post', `/${id}/members`, { email: member.email });
  expect(added.status).toBe(201);
  return { owner, member, stranger, id, publicKey };
}

/** Every route that names a project. New routes must be added here. */
const routesFor = (memberId: string): [Method, string, object?][] => [
  ['get', ''],
  ['get', '/overview'],
  ['patch', '', { name: 'Taken over' }],
  ['post', '/rotate-key'],
  ['post', '/members', { email: `someone@${domain}` }],
  ['delete', `/members/${memberId}`],
  ['delete', ''],
];

afterAll(async () => {
  const inTest = { user: { email: { endsWith: `@${domain}` } } };
  await prisma.project.deleteMany({ where: { members: { some: inTest } } });
  await prisma.user.deleteMany({ where: inTest.user });
  await prisma.$disconnect();
});

test('a new project has a key, an owner and no allowed websites', async () => {
  const owner = await newUser();
  const project = await newProject(owner, '  My shop ');
  expect(project).toEqual({
    id: project.id,
    name: 'My shop',
    role: 'owner',
    publicKey: expect.stringMatching(/^pk_[\w-]{24}$/) as string,
    allowedOrigins: [],
    emailAlerts: true,
    members: [{ userId: owner.id, email: owner.email, role: 'owner' }],
  });
});

test('every route needs a login', async () => {
  const { id, member } = await team();
  for (const [method, path, body] of routesFor(member.id)) {
    const reply = await request(app)[method](`/api/projects/${id}${path}`).send(body);
    expect(reply.status).toBe(401);
  }
  expect((await request(app).get('/api/projects')).status).toBe(401);
  expect((await request(app).post('/api/projects').send({ name: 'x' })).status).toBe(401);
});

test('a stranger gets exactly the same 404 as for a project that does not exist', async () => {
  const { id, publicKey, member, stranger, owner } = await team();
  for (const [method, path, body] of routesFor(member.id)) {
    const real = await stranger.call(method, `/${id}${path}`, body);
    const missing = await stranger.call(method, `/${randomUUID()}${path}`, body);
    const malformed = await stranger.call(method, `/not-an-id${path}`, body);
    expect(real.status).toBe(404);
    expect(real.body).toEqual({ error: 'Project not found', code: 'not_found' });
    expect([missing.status, missing.body]).toEqual([404, real.body]);
    expect([malformed.status, malformed.body]).toEqual([404, real.body]);
  }
  const unchanged = projectSchema.parse((await owner.call('get', `/${id}`)).body);
  expect(unchanged).toMatchObject({ name: 'My shop', publicKey });
  expect(unchanged.members).toHaveLength(2);
});

test('a member can look but not change anything', async () => {
  const { id, owner, member, publicKey } = await team();
  const view = await member.call('get', `/${id}`);
  expect(projectSchema.parse(view.body)).toMatchObject({ role: 'member', publicKey });

  for (const [method, path, body] of routesFor(owner.id).filter(([method]) => method !== 'get')) {
    const reply = await member.call(method, `/${id}${path}`, body);
    expect([path, reply.status]).toEqual([path, 403]);
    expect(reply.body).toMatchObject({ code: 'owner_only' });
  }
});

test('only the owner deletes a project, and then it is gone for everyone', async () => {
  const { id, owner, member, stranger } = await team();
  expect((await stranger.call('delete', `/${id}`)).status).toBe(404);
  expect((await member.call('delete', `/${id}`)).status).toBe(403);
  expect((await member.call('get', `/${id}`)).status).toBe(200);

  expect((await owner.call('delete', `/${id}`)).status).toBe(204);
  for (const user of [owner, member]) {
    expect((await user.call('get', `/${id}`)).status).toBe(404);
    expect((await user.call('get')).body).toEqual({ projects: [] });
  }
  expect((await owner.call('delete', `/${id}`)).status).toBe(404);
});

test('a deleted project makes room for a new one', async () => {
  const owner = await newUser();
  const projects: Project[] = [];
  for (let i = 0; i < MAX_OWNED_PROJECTS; i++) projects.push(await newProject(owner));
  expect((await owner.call('post', '', { name: 'One more' })).status).toBe(409);
  await owner.call('delete', `/${projects[0]!.id}`);
  expect((await owner.call('post', '', { name: 'One more' })).status).toBe(201);
});

test('everyone switches email alerts only for themselves, and members start without', async () => {
  const { id, owner, member, stranger } = await team();
  const setting = async (user: TestUser) =>
    projectSchema.parse((await user.call('get', `/${id}`)).body).emailAlerts;
  expect([await setting(owner), await setting(member)]).toEqual([true, false]);

  const reply = await member.call('patch', `/${id}/alerts`, { emailAlerts: true });
  expect(projectSchema.parse(reply.body).emailAlerts).toBe(true);
  await owner.call('patch', `/${id}/alerts`, { emailAlerts: false });
  expect([await setting(owner), await setting(member)]).toEqual([false, true]);

  const change = { emailAlerts: true };
  expect((await stranger.call('patch', `/${id}/alerts`, change)).status).toBe(404);
  expect((await request(app).patch(`/api/projects/${id}/alerts`).send(change)).status).toBe(401);
  for (const body of [{}, { emailAlerts: 'yes' }, { ...change, userId: owner.id }]) {
    expect((await member.call('patch', `/${id}/alerts`, body)).status).toBe(400);
  }
});

test('the list shows only my projects, with my role', async () => {
  const { id, owner, member, stranger } = await team();
  const own = await newProject(member, 'Own project');
  const list = async (user: TestUser) =>
    projectListSchema.parse((await user.call('get')).body).projects;

  expect(await list(owner)).toEqual([{ id, name: 'My shop', role: 'owner' }]);
  expect(await list(member)).toEqual([
    { id: own.id, name: 'Own project', role: 'owner' },
    { id, name: 'My shop', role: 'member' },
  ]);
  expect(await list(stranger)).toEqual([]);
});

test('the owner changes the name and websites separately', async () => {
  const { id, owner } = await team();
  const patch = (body: object) => owner.call('patch', `/${id}`, body);

  const origins = await patch({ allowedOrigins: ['https://Shop.test/', 'http://localhost:3000'] });
  expect(origins.body).toMatchObject({
    name: 'My shop',
    allowedOrigins: ['https://shop.test', 'http://localhost:3000'],
  });
  const renamed = await patch({ name: 'New name' });
  expect(renamed.body).toMatchObject({
    name: 'New name',
    allowedOrigins: ['https://shop.test', 'http://localhost:3000'],
  });
  expect((await patch({ allowedOrigins: [] })).body).toMatchObject({ allowedOrigins: [] });
});

test('bad changes are refused and name the field', async () => {
  const { id, owner } = await team();
  const bad = await owner.call('patch', `/${id}`, {
    allowedOrigins: ['https://ok.test', 'https://*.shop.test'],
  });
  expect(bad.status).toBe(400);
  expect(bad.body).toHaveProperty(['fields', 'allowedOrigins.1']);

  for (const body of [{}, { publicKey: 'pk_chosen' }, { role: 'owner' }, { name: '' }]) {
    expect((await owner.call('patch', `/${id}`, body)).status).toBe(400);
  }
});

test('a new key replaces the old one', async () => {
  const { id, owner, publicKey } = await team();
  const reply = await owner.call('post', `/${id}/rotate-key`);
  const next = projectSchema.parse(reply.body).publicKey;
  expect(next).not.toBe(publicKey);
  expect(await prisma.project.count({ where: { publicKey } })).toBe(0);
  expect(await prisma.project.count({ where: { publicKey: next } })).toBe(1);
});

test('members are added by email, once, and need an account', async () => {
  const { id, owner, member } = await team();
  const add = (email: string) => owner.call('post', `/${id}/members`, { email });

  const again = await add(member.email.toUpperCase());
  expect([again.status, (again.body as { code: string }).code]).toEqual([409, 'already_member']);
  const self = await add(owner.email);
  expect([self.status, (self.body as { code: string }).code]).toEqual([409, 'already_member']);
  const unknown = await add(`nobody@${domain}`);
  expect(unknown.status).toBe(404);
  expect(unknown.body).toMatchObject({ code: 'user_not_found' });
  expect(unknown.body).toHaveProperty('fields.email');
});

test('a removed member loses access on the next request', async () => {
  const { id, owner, member } = await team();
  expect((await member.call('get', `/${id}`)).status).toBe(200);
  expect((await owner.call('delete', `/${id}/members/${member.id}`)).status).toBe(204);
  expect((await member.call('get', `/${id}`)).status).toBe(404);
  expect((await owner.call('delete', `/${id}/members/${member.id}`)).status).toBe(404);
});

test('a member can leave, but the owner cannot', async () => {
  const { id, owner, member } = await team();
  expect((await member.call('delete', `/${id}/members/${member.id}`)).status).toBe(204);
  const reply = await owner.call('delete', `/${id}/members/${owner.id}`);
  expect(reply.status).toBe(409);
  expect(reply.body).toMatchObject({ code: 'cannot_remove_owner' });
  expect((await owner.call('get', `/${id}`)).status).toBe(200);
});

test('the database refuses a second owner and deleting an owner', async () => {
  const { id, owner, stranger } = await team();
  await expect(
    prisma.member.create({ data: { projectId: id, userId: stranger.id, role: 'owner' } }),
  ).rejects.toMatchObject({ code: 'P2002' });
  await expect(prisma.user.delete({ where: { id: owner.id } })).rejects.toMatchObject({
    code: 'P2003',
  });
});

test('the project limit holds even when requests arrive together', async () => {
  const owner = await newUser();
  await prisma.project
    .createManyAndReturn({
      data: Array.from({ length: MAX_OWNED_PROJECTS - 1 }, (_, i) => ({
        name: `Project ${i}`,
        publicKey: `pk_test_${randomUUID()}`,
      })),
      select: { id: true },
    })
    .then((projects) =>
      prisma.member.createMany({
        data: projects.map(({ id }) => ({
          projectId: id,
          userId: owner.id,
          role: 'owner' as const,
        })),
      }),
    );
  const together = <T>(call: () => PromiseLike<T>) => Promise.all(Array.from({ length: 10 }, call));
  // Opens the database connections first. Otherwise opening them spreads the requests out, and
  // this test passes even without the lock.
  await together(() => prisma.$queryRaw`SELECT 1 FROM pg_sleep(0.1)`);

  const replies = await together(() => owner.call('post', '', { name: 'One more' }));
  expect(replies.filter((reply) => reply.status === 201)).toHaveLength(1);
  expect(replies.filter((reply) => reply.status === 409)).toHaveLength(9);
});

test('adding members is limited for each user', async () => {
  const [owner, other] = await Promise.all([newUser(), newUser()]);
  const { id } = await newProject(owner);
  const otherProject = await newProject(other);
  const body = { email: `nobody@${domain}` };
  for (let i = 0; i < 30; i++) {
    expect((await owner.call('post', `/${id}/members`, body)).status).toBe(404);
  }
  expect((await owner.call('post', `/${id}/members`, body)).status).toBe(429);
  expect((await other.call('post', `/${otherProject.id}/members`, body)).status).toBe(404);
});

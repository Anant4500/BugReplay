import { randomUUID } from 'node:crypto';
import { createPrismaClient } from '@bugreplay/db';
import type { ErrorRecord, GroupErrorsJob } from '@bugreplay/shared';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { afterAll, expect, test, vi } from 'vitest';
import { loadWorkerEnv } from '../env.ts';
import { createErrorsWorker } from '../errors/errors.worker.ts';
import { groupErrors } from '../errors/group-errors.ts';
import { createAlertQueue, createAlertsWorker } from './alerts.worker.ts';
import { findWaitingAlerts, MAX_ALERTS_PER_HOUR } from './create-alerts.ts';
import { createMailer, type Mailer } from './mailer.ts';
import { sendAlert } from './send-alert.ts';

const env = loadWorkerEnv();
const prisma = createPrismaClient(env.DATABASE_URL);
const runId = randomUUID();
const dashboardUrl = 'https://bugreplay.test';

const makeError = (type = 'TypeError'): ErrorRecord => ({
  type,
  message: 'Cannot load order 1',
  stack: 'at pay (https://shop.test/checkout.js:1:1)',
  at: Date.now(),
});

/** A project whose people have these settings for email alerts. */
async function newProject(settings: boolean[] = [true]) {
  const project = await prisma.project.create({
    data: {
      name: runId,
      publicKey: `pk_${randomUUID()}`,
      members: {
        create: settings.map((emailAlerts, i) => ({
          emailAlerts,
          role: i === 0 ? ('owner' as const) : ('member' as const),
          user: { create: { email: `${i}-${randomUUID()}@${runId}.test`, passwordHash: 'x' } },
        })),
      },
    },
    include: { members: { include: { user: true }, orderBy: { user: { email: 'asc' } } } },
  });
  return { id: project.id, emails: project.members.map(({ user }) => user.email) };
}

async function newJob(projectId: string, errors = [makeError()]): Promise<GroupErrorsJob> {
  const session = await prisma.session.create({
    data: { id: randomUUID(), projectId, startUrl: 'https://shop.test/', browser: 'x' },
  });
  return { projectId, sessionId: session.id, seq: 0, receivedAt: new Date().toISOString(), errors };
}

/** Groups the errors of a new recording and returns its alerts. */
async function report(projectId: string, errors?: ErrorRecord[]) {
  const job = await newJob(projectId, errors);
  await groupErrors(prisma, job);
  return findWaitingAlerts(prisma, job);
}

/** Remembers emails instead of sending them. */
function fakeMailer() {
  const sent: string[] = [];
  const broken = new Set<string>();
  const mailer: Mailer = {
    send: (to) => {
      if (broken.has(to)) return Promise.reject(new Error('Mailbox unavailable'));
      sent.push(to);
      return Promise.resolve();
    },
    close: () => {},
  };
  return { sent, broken, options: { prisma, mailer, dashboardUrl } };
}

/** The emails that really arrived in Mailpit. */
async function inbox(address: string): Promise<{ ID: string; Subject: string }[]> {
  const query = encodeURIComponent(`to:"${address}"`);
  const reply = await fetch(`http://localhost:8025/api/v1/search?query=${query}`);
  return ((await reply.json()) as { messages: { ID: string; Subject: string }[] }).messages;
}

const alertsOf = (projectId: string) =>
  prisma.alert.findMany({ where: { group: { projectId } }, orderBy: { createdAt: 'asc' } });

afterAll(async () => {
  // Mailpit is shared with development, so only the emails of this run are removed.
  const query = encodeURIComponent(`to:"${runId}.test"`);
  await fetch(`http://localhost:8025/api/v1/search?query=${query}`, { method: 'DELETE' });
  await prisma.session.deleteMany({ where: { project: { name: runId } } });
  await prisma.project.deleteMany({ where: { name: runId } });
  await prisma.user.deleteMany({ where: { email: { endsWith: `@${runId}.test` } } });
  await prisma.$disconnect();
});

// Takes under a second, but 100 jobs need more on a busy computer.
test('T08: 100 identical errors at once send one real email', { timeout: 15_000 }, async () => {
  const { id, emails } = await newProject();
  const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
  const [errorQueueName, alertQueueName] = [`test-${randomUUID()}`, `test-${randomUUID()}`];
  const errorQueue = new Queue(errorQueueName, { connection });
  const alertQueue = createAlertQueue(connection, alertQueueName);
  const mailer = createMailer(env.SMTP_URL, env.MAIL_FROM);

  const jobs = await Promise.all(Array.from({ length: 100 }, () => newJob(id)));
  await errorQueue.addBulk(jobs.map((data) => ({ name: 'group', data })));
  const workers = [
    createErrorsWorker(connection, prisma, alertQueue.queueAlert, errorQueueName),
    createErrorsWorker(connection, prisma, alertQueue.queueAlert, errorQueueName),
    createAlertsWorker(connection, { prisma, mailer, dashboardUrl }, alertQueueName),
  ];
  await vi.waitFor(
    async () => {
      const group = await prisma.errorGroup.findFirst({ where: { projectId: id } });
      expect(group?.count).toBe(100);
      expect((await alertsOf(id)).map(({ finishedAt }) => finishedAt !== null)).toEqual([true]);
    },
    { timeout: 12_000, interval: 100 },
  );
  // Closing waits for running jobs, so a second email would have been sent by now.
  await Promise.all(workers.map((worker) => worker.close()));

  const messages = await inbox(emails[0]!);
  expect(messages.map(({ Subject }) => Subject)).toEqual([`[${runId}] New error: TypeError`]);
  const reply = await fetch(`http://localhost:8025/api/v1/message/${messages[0]!.ID}`);
  const { Text } = (await reply.json()) as { Text: string };
  const group = await prisma.errorGroup.findFirstOrThrow({ where: { projectId: id } });
  expect(Text).toContain(`${dashboardUrl}/errors/${group.id}`);

  mailer.close();
  await errorQueue.obliterate({ force: true });
  await errorQueue.close();
  await alertQueue.close();
  const leftovers = new Queue(alertQueueName, { connection });
  await leftovers.obliterate({ force: true });
  await leftovers.close();
  connection.disconnect();
});

test('a known error sends nothing, a resolved one that returns does, an ignored one does not', async () => {
  const { id } = await newProject();
  const setStatus = (status: 'resolved' | 'ignored') =>
    prisma.errorGroup.updateMany({ where: { projectId: id }, data: { status } });

  expect(await report(id)).toHaveLength(1);
  expect(await report(id)).toEqual([]);
  await setStatus('resolved');
  // Two visitors at the same moment: still one alert.
  const both = await Promise.all([report(id), report(id)]);
  expect(both.flat()).toHaveLength(1);
  await setStatus('ignored');
  expect(await report(id)).toEqual([]);
  expect((await alertsOf(id)).map(({ reason }) => reason)).toEqual(['new', 'returned']);
});

test('T09: a job that runs twice sends one email', async () => {
  const { id, emails } = await newProject();
  const { sent, options } = fakeMailer();
  const job = await newJob(id);
  await groupErrors(prisma, job);
  const [alertId] = await findWaitingAlerts(prisma, job);
  // The worker stopped before the alert was queued. The second run finds the same alert.
  await groupErrors(prisma, job);
  expect(await findWaitingAlerts(prisma, job)).toEqual([alertId]);

  await sendAlert(options, alertId!);
  await sendAlert(options, alertId!);
  expect(sent).toEqual(emails);
  expect(await findWaitingAlerts(prisma, job)).toEqual([]);
});

test('if one address fails, the others get the email once and only that one is tried again', async () => {
  const { id, emails } = await newProject([true, true, true]);
  const { sent, broken, options } = fakeMailer();
  const [alertId] = await report(id);
  broken.add(emails[1]!);

  const attempt = sendAlert(options, alertId!);
  // The message is logged, so it must not contain an address.
  await expect(attempt).rejects.toThrow(/^1 of 3 emails could not be sent$/);
  expect(sent.toSorted()).toEqual([emails[0], emails[2]]);

  broken.clear();
  await sendAlert(options, alertId!);
  expect(sent.toSorted()).toEqual(emails);
});

test('an email waits while the mail server is down', async () => {
  const { id, emails } = await newProject();
  const [alertId] = await report(id);
  const down = createMailer('smtp://localhost:1', env.MAIL_FROM);
  await expect(sendAlert({ prisma, mailer: down, dashboardUrl }, alertId!)).rejects.toThrow();
  down.close();

  const mailer = createMailer(env.SMTP_URL, env.MAIL_FROM);
  await sendAlert({ prisma, mailer, dashboardUrl }, alertId!);
  mailer.close();
  expect(await inbox(emails[0]!)).toHaveLength(1);
});

test('only people who want alerts and are still in the project get them', async () => {
  const { id, emails } = await newProject([true, false, true]);
  const { sent, options } = fakeMailer();
  const [alertId] = await report(id);
  // Removed after the error happened, but before the email was sent.
  await prisma.member.deleteMany({ where: { projectId: id, user: { email: emails[2]! } } });
  await sendAlert(options, alertId!);
  expect(sent).toEqual([emails[0]]);

  // Whoever switches alerts on later does not get old ones, even if the job runs again.
  await prisma.member.updateMany({ where: { projectId: id }, data: { emailAlerts: true } });
  await sendAlert(options, alertId!);
  expect(sent).toEqual([emails[0]]);
});

test('an error that is ignored before the email is sent stays quiet', async () => {
  const { id } = await newProject();
  const { sent, options } = fakeMailer();
  const [alertId] = await report(id);
  await prisma.errorGroup.updateMany({ where: { projectId: id }, data: { status: 'ignored' } });
  await sendAlert(options, alertId!);
  expect(sent).toEqual([]);
  expect(await alertsOf(id)).toMatchObject([{ finishedAt: expect.any(Date) as Date }]);
});

test('made-up errors cannot flood an inbox, also when they arrive together', async () => {
  const [{ id }, other] = await Promise.all([newProject(), newProject()]);
  const types = Array.from({ length: 24 }, (_, i) => `Error${'x'.repeat(i)}`);
  await Promise.all(
    [0, 1, 2, 3, 4, 5].map((n) => report(id, types.slice(n * 4, n * 4 + 4).map(makeError))),
  );
  expect(await alertsOf(id)).toHaveLength(MAX_ALERTS_PER_HOUR);
  // The dashboard still shows all of them, and other projects are not affected.
  expect(await prisma.errorGroup.count({ where: { projectId: id } })).toBe(types.length);
  expect(await report(other.id)).toHaveLength(1);

  // An hour later there is room again.
  await prisma.alert.updateMany({
    where: { group: { projectId: id } },
    data: { createdAt: new Date(Date.now() - 61 * 60_000) },
  });
  expect(await report(id, [makeError('Later')])).toHaveLength(1);
});

test('an alert of a deleted project is dropped', async () => {
  const { id } = await newProject();
  const { sent, options } = fakeMailer();
  const [alertId] = await report(id);
  await prisma.session.deleteMany({ where: { projectId: id } });
  await prisma.project.delete({ where: { id } });
  await sendAlert(options, alertId!);
  expect(sent).toEqual([]);
});

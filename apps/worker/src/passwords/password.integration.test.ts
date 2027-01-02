import { randomUUID } from 'node:crypto';
import { createPrismaClient, hashLinkToken } from '@bugreplay/db';
import { afterAll, expect, test } from 'vitest';
import { loadWorkerEnv } from '../env.ts';
import { createMailer, type Email, type Mailer } from '../alerts/mailer.ts';
import { sendPasswordLink } from './password.worker.ts';

const env = loadWorkerEnv();
const prisma = createPrismaClient(env.DATABASE_URL);
const runId = randomUUID();
const mailApi = process.env.MAIL_API_URL!;
const dashboardUrl = 'https://bugreplay.test';

const sent: { to: string; email: Email }[] = [];
const mailer: Mailer = {
  send: (to, email) => Promise.resolve(void sent.push({ to, email })),
  close: () => {},
};
const newUser = () =>
  prisma.user.create({
    data: { email: `${randomUUID()}@${runId}.test`, passwordHash: 'unchanged' },
  });
const tokenIn = ({ text }: Email) => /\/new-password#([\w-]{43})$/m.exec(text)?.[1];

afterAll(async () => {
  const query = encodeURIComponent(`to:"${runId}.test"`);
  await fetch(`${mailApi}/search?query=${query}`, { method: 'DELETE' });
  await prisma.user.deleteMany({ where: { email: { endsWith: `@${runId}.test` } } });
  await prisma.$disconnect();
});

test('an account gets a link that works for one hour, and only the latest one counts', async () => {
  const user = await newUser();
  await sendPasswordLink({ prisma, mailer, dashboardUrl }, user.email);
  await sendPasswordLink({ prisma, mailer, dashboardUrl }, user.email);
  const emails = sent.filter(({ to }) => to === user.email);
  const tokens = emails.map(({ email }) => tokenIn(email)!);
  expect(new Set(tokens).size).toBe(2);
  expect(emails[1]!.email.html).toContain(`${dashboardUrl}/new-password#${tokens[1]}`);

  const link = await prisma.passwordLink.findUniqueOrThrow({ where: { userId: user.id } });
  expect(link.tokenHash).toBe(hashLinkToken(tokens[1]!));
  const minutes = (link.expiresAt.getTime() - Date.now()) / 60_000;
  expect(minutes).toBeGreaterThan(59);
  expect(minutes).toBeLessThanOrEqual(60);
  // Asking changes nothing. Anyone can do it for any email.
  expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).passwordHash).toBe(
    'unchanged',
  );
});

test('an unknown email gets nothing', async () => {
  const email = `${randomUUID()}@${runId}.test`;
  await sendPasswordLink({ prisma, mailer, dashboardUrl }, email);
  expect(sent.some(({ to }) => to === email)).toBe(false);
});

test('the email really arrives', async () => {
  const user = await newUser();
  const real = createMailer(env.SMTP_URL, env.MAIL_FROM);
  await sendPasswordLink({ prisma, mailer: real, dashboardUrl }, user.email);
  real.close();
  const query = encodeURIComponent(`to:"${user.email}"`);
  const reply = await fetch(`${mailApi}/search?query=${query}`);
  const { messages } = (await reply.json()) as { messages: { Subject: string }[] };
  expect(messages.map(({ Subject }) => Subject)).toEqual(['Choose a new password for BugReplay']);
});

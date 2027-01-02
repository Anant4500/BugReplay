import {
  createPasswordLink,
  passwordLinkUrl,
  RESET_LINK_MS,
  type PrismaClient,
} from '@bugreplay/db';
import { PASSWORD_QUEUE, passwordEmailJobSchema } from '@bugreplay/shared';
import { Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import type { Mailer } from '../alerts/mailer.ts';
import { createPasswordEmail } from './password-email.ts';

interface PasswordEmailOptions {
  prisma: PrismaClient;
  mailer: Mailer;
  /** Where the dashboard is, such as https://app.example.com */
  dashboardUrl: string;
}

/**
 * Sends a link for a new password, if the email belongs to an account. The link is made here and not by the
 * API, so its secret is never in the queue. If the job runs twice, only the latest link works.
 */
export async function sendPasswordLink(
  { prisma, mailer, dashboardUrl }: PasswordEmailOptions,
  email: string,
): Promise<void> {
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) return;
  const token = await createPasswordLink(prisma, user.id, RESET_LINK_MS);
  await mailer.send(email, createPasswordEmail(passwordLinkUrl(dashboardUrl, token)));
}

export function createPasswordWorker(
  connection: Redis,
  options: PasswordEmailOptions,
  queueName = PASSWORD_QUEUE,
) {
  return new Worker(
    queueName,
    async (job) => {
      await sendPasswordLink(options, passwordEmailJobSchema.parse(job.data).email);
    },
    { connection, concurrency: 5 },
  );
}

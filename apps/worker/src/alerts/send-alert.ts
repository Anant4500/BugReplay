import type { PrismaClient } from '@bugreplay/db';
import { createAlertEmail } from './alert-email.ts';
import type { Mailer } from './mailer.ts';

interface SendAlertOptions {
  prisma: PrismaClient;
  mailer: Mailer;
  /** Where the dashboard is, such as https://app.example.com */
  dashboardUrl: string;
}

/**
 * Sends one alert to everyone who wants it. Each sent email is remembered at once, so if a later one
 * fails, the next attempt continues with the people who are still waiting.
 *
 * If the worker stops between sending and remembering, one email arrives twice. The other order could
 * lose it.
 */
export async function sendAlert(
  { prisma, mailer, dashboardUrl }: SendAlertOptions,
  alertId: string,
): Promise<void> {
  const alert = await prisma.alert.findUnique({
    where: { id: alertId },
    select: {
      reason: true,
      finishedAt: true,
      deliveries: { select: { userId: true } },
      group: {
        select: {
          id: true,
          type: true,
          message: true,
          status: true,
          project: {
            select: {
              id: true,
              name: true,
              deletedAt: true,
              // Read for every attempt. Whoever left or switched alerts off gets nothing.
              members: {
                where: { emailAlerts: true },
                select: { userId: true, user: { select: { email: true } } },
              },
            },
          },
        },
      },
    },
  });
  if (!alert || alert.finishedAt) return;

  const { group, reason } = alert;
  const { project } = group;
  const done = new Set(alert.deliveries.map(({ userId }) => userId));
  // Someone may have ignored the error or deleted the project while the mail server was down.
  const isUnwanted = group.status === 'ignored' || project.deletedAt !== null;
  const waiting = isUnwanted ? [] : project.members.filter(({ userId }) => !done.has(userId));
  const email = createAlertEmail({
    projectName: project.name,
    reason,
    type: group.type,
    message: group.message,
    errorUrl: `${dashboardUrl}/errors/${group.id}`,
    settingsUrl: `${dashboardUrl}/projects/${project.id}/settings`,
  });

  let failed = 0;
  for (const { userId, user } of waiting) {
    try {
      await mailer.send(user.email, email);
    } catch {
      // One wrong address must not stop the others.
      failed += 1;
      continue;
    }
    await prisma.alertDelivery.createMany({ data: { alertId, userId }, skipDuplicates: true });
  }
  // The queue tries again later. No address is in this message, because it is logged.
  if (failed > 0) throw new Error(`${failed} of ${waiting.length} emails could not be sent`);
  await prisma.alert.update({ where: { id: alertId }, data: { finishedAt: new Date() } });
}

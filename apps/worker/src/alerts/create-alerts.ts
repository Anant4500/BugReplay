import type { PrismaClient } from '@bugreplay/db';

/** Made-up errors must not flood anyone's inbox. More errors are still shown in the dashboard. */
export const MAX_ALERTS_PER_HOUR = 10;

export type Transaction = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

export interface NewAlert {
  groupId: string;
  reason: 'new' | 'returned';
}

interface Batch {
  projectId: string;
  sessionId: string;
  seq: number;
}

/**
 * Saves alerts in the same transaction as the errors, so an alert can neither get lost nor exist without
 * its error. Must be the last step: it waits for other jobs of the project, and they must never wait
 * for a group that this job still holds.
 */
export async function createAlerts(
  tx: Transaction,
  { projectId, sessionId, seq }: Batch,
  alerts: NewAlert[],
): Promise<void> {
  if (alerts.length === 0) return;
  // One job per project at a time, so two jobs cannot both take the last place of the hour.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${projectId}, 0))`;
  const recent = await tx.alert.count({
    where: { group: { projectId }, createdAt: { gt: new Date(Date.now() - 60 * 60_000) } },
  });
  await tx.alert.createMany({
    data: alerts
      .slice(0, Math.max(0, MAX_ALERTS_PER_HOUR - recent))
      .map((alert) => ({ ...alert, sessionId, seq })),
  });
}

/** The alerts of a batch that are not sent yet. */
export async function findWaitingAlerts(
  prisma: PrismaClient,
  { sessionId, seq }: Batch,
): Promise<string[]> {
  const alerts = await prisma.alert.findMany({
    where: { sessionId, seq, finishedAt: null },
    select: { id: true },
  });
  return alerts.map(({ id }) => id);
}

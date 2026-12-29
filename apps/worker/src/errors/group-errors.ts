import type { PrismaClient } from '@bugreplay/db';
import type { ErrorRecord, GroupErrorsJob } from '@bugreplay/shared';
import { createAlerts, type NewAlert, type Transaction } from '../alerts/create-alerts.ts';
import { fingerprint } from './fingerprint.ts';

/**
 * A real website has far fewer different errors. Without a limit, made-up errors with random texts
 * could fill the database.
 */
export const MAX_GROUPS_PER_PROJECT = 1000;

/** Later than any real clock, and still a date that PostgreSQL can store. */
const LATEST_TIME = Date.UTC(2100, 0);

/** PostgreSQL cannot store a zero byte. */
const clean = (text: string) => text.replaceAll('\0', '');

const hasCode = (error: unknown, code: string) =>
  error instanceof Error && 'code' in error && error.code === code;

/** Finds the group for an error or creates it. Null if the project already has too many groups. */
async function findGroup(
  tx: Transaction,
  projectId: string,
  code: string,
  { type, message, stack }: ErrorRecord,
  receivedAt: Date,
): Promise<{ id: string; isNew: boolean } | null> {
  const where = { projectId_fingerprint: { projectId, fingerprint: code } };
  const known = await tx.errorGroup.findUnique({ where, select: { id: true } });
  if (known) return { ...known, isNew: false };
  if ((await tx.errorGroup.count({ where: { projectId } })) >= MAX_GROUPS_PER_PROJECT) return null;

  const { count } = await tx.errorGroup.createMany({
    data: {
      projectId,
      fingerprint: code,
      type: clean(type),
      message: clean(message),
      stack: clean(stack),
      firstSeenAt: receivedAt,
      lastSeenAt: receivedAt,
    },
    // Another job may have created the same group a moment ago.
    skipDuplicates: true,
  });
  const created = await tx.errorGroup.findUniqueOrThrow({ where, select: { id: true } });
  return { ...created, isNew: count === 1 };
}

/**
 * Adds the errors of one batch to their groups. The queue may run a job twice, so only errors that are
 * really new in the database are counted.
 */
export async function groupErrors(prisma: PrismaClient, job: GroupErrorsJob): Promise<void> {
  const { projectId, sessionId, seq, errors } = job;
  const receivedAt = new Date(job.receivedAt);

  // Someone may have deleted the recording or the project while the job was waiting.
  const session = await prisma.session.count({
    where: { id: sessionId, deletedAt: null, project: { deletedAt: null } },
  });
  if (session === 0) return;

  const byFingerprint = new Map<string, { error: ErrorRecord; position: number }[]>();
  errors.forEach((error, position) => {
    const code = fingerprint(error);
    byFingerprint.set(code, [...(byFingerprint.get(code) ?? []), { error, position }]);
  });
  // Always in the same order. Two jobs that lock the same groups in a different order would wait for
  // each other forever.
  const groups = [...byFingerprint].sort(([a], [b]) => (a < b ? -1 : 1));

  try {
    await prisma.$transaction(async (tx) => {
      const alerts: NewAlert[] = [];
      for (const [code, items] of groups) {
        const group = await findGroup(tx, projectId, code, items[0]!.error, receivedAt);
        if (!group) continue;
        const { count } = await tx.errorEvent.createMany({
          data: items.map(({ error, position }) => ({
            sessionId,
            seq,
            position,
            groupId: group.id,
            occurredAt: new Date(Math.min(error.at, LATEST_TIME)),
            receivedAt,
          })),
          skipDuplicates: true,
        });
        if (count === 0) continue;

        // A resolved error that happens again is open again. An ignored one stays ignored. Of several
        // jobs at the same moment, only one makes this change, and only that one creates an alert.
        const { count: returned } = await tx.errorGroup.updateMany({
          where: { id: group.id, status: 'resolved' },
          data: { status: 'open' },
        });
        if (group.isNew) alerts.push({ groupId: group.id, reason: 'new' });
        else if (returned > 0) alerts.push({ groupId: group.id, reason: 'returned' });

        // Jobs can finish in another order than they arrived, so the latest time wins.
        await tx.$executeRaw`
          UPDATE error_groups
          SET count = count + ${count},
              last_seen_at = GREATEST(last_seen_at, ${receivedAt})
          WHERE id = ${group.id}::uuid`;
      }
      await createAlerts(tx, job, alerts);
    });
  } catch (error) {
    // The recording or its project was deleted while the job was waiting. Nothing is left to do.
    if (hasCode(error, 'P2003')) return;
    throw error;
  }
}

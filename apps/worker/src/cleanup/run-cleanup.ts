import { daysBefore, ERROR_DAYS, RECORDING_DAYS, type DeletionJob } from '@bugreplay/shared';
import { deleteMarked, type CleanupTools } from './delete-marked.ts';
import { sweepFiles } from './sweep-files.ts';

const IDS_AT_ONCE = 100;
const DELETIONS_AT_ONCE = 5;

/** Deletes everything whose time is over. Every step can run twice, and continues where it stopped. */
export async function runCleanup(tools: CleanupTools, now = new Date()): Promise<void> {
  const { prisma } = tools;
  let failed = 0;

  async function attempt(step: () => Promise<unknown>) {
    try {
      await step();
    } catch {
      // One problem must not stop the rest. The next run tries it again.
      failed += 1;
    }
  }

  /** Works through ids in order, so one that fails again and again cannot hold up the others. */
  async function deleteAll(
    kind: DeletionJob['kind'],
    findNext: (after: string | undefined) => Promise<{ id: string }[]>,
  ) {
    let after: string | undefined;
    for (;;) {
      const rows = await findNext(after);
      if (rows.length === 0) return;
      for (let i = 0; i < rows.length; i += DELETIONS_AT_ONCE) {
        const group = rows.slice(i, i + DELETIONS_AT_ONCE);
        await Promise.all(group.map(({ id }) => attempt(() => deleteMarked(tools, { kind, id }))));
      }
      after = rows.at(-1)!.id;
    }
  }

  // Marking hides old recordings at once and stops new batches for them.
  await attempt(() =>
    prisma.session.updateMany({
      where: { startedAt: { lt: daysBefore(now, RECORDING_DAYS) }, deletedAt: null },
      data: { deletedAt: now },
    }),
  );
  // These two also find deletions whose own job was lost.
  await attempt(() =>
    deleteAll('recording', (after) =>
      prisma.session.findMany({
        where: { deletedAt: { lte: now }, purgedAt: null, ...(after && { id: { gt: after } }) },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: IDS_AT_ONCE,
      }),
    ),
  );
  await attempt(() =>
    deleteAll('project', (after) =>
      prisma.project.findMany({
        where: { deletedAt: { lte: now }, ...(after && { id: { gt: after } }) },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: IDS_AT_ONCE,
      }),
    ),
  );
  // A visit lasts an hour at most, so after a day no late batch can arrive.
  await attempt(() =>
    prisma.session.deleteMany({
      where: { deletedAt: { lt: daysBefore(now, 1) }, purgedAt: { not: null } },
    }),
  );
  await attempt(() =>
    prisma.errorGroup.deleteMany({ where: { lastSeenAt: { lt: daysBefore(now, ERROR_DAYS) } } }),
  );
  await attempt(() => prisma.share.deleteMany({ where: { expiresAt: { lt: now } } }));
  await attempt(() => prisma.refreshToken.deleteMany({ where: { expiresAt: { lt: now } } }));
  await attempt(() => prisma.passwordLink.deleteMany({ where: { expiresAt: { lt: now } } }));
  await attempt(() => sweepFiles(tools, now));

  if (failed > 0) throw new Error(`${failed} parts of the cleanup failed`);
}

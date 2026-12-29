import type { PrismaClient } from '@bugreplay/db';
import type { DeletionJob } from '@bugreplay/shared';
import { projectPrefix, recordingPrefix, type Storage } from '@bugreplay/storage';

export interface CleanupTools {
  prisma: PrismaClient;
  storage: Pick<Storage, 'removeAll' | 'listFiles' | 'removeFiles'>;
}

const SESSIONS_AT_ONCE = 500;

/**
 * Removes the data of a recording that is marked as deleted. The files go first: only the database
 * knows that they exist, so its rows must stay until the files are gone.
 *
 * An almost empty row stays for a day. The visitor's page may still be open, and without the row the
 * next batch would create the recording again.
 */
async function deleteRecording({ prisma, storage }: CleanupTools, id: string): Promise<void> {
  const session = await prisma.session.findUnique({
    where: { id },
    select: { projectId: true, deletedAt: true, purgedAt: true },
  });
  // Without the mark nothing is ever removed, whatever the job says.
  if (!session?.deletedAt || session.purgedAt) return;

  await storage.removeAll(recordingPrefix(session.projectId, id));
  await prisma.$transaction([
    prisma.chunk.deleteMany({ where: { sessionId: id } }),
    prisma.errorEvent.deleteMany({ where: { sessionId: id } }),
    prisma.share.deleteMany({ where: { sessionId: id } }),
    prisma.session.updateMany({
      where: { id },
      data: { purgedAt: new Date(), startUrl: '', browser: '' },
    }),
  ]);
}

/** Removes a project that is marked as deleted, with everything in it. */
async function deleteProject({ prisma, storage }: CleanupTools, id: string): Promise<void> {
  const project = await prisma.project.findUnique({ where: { id }, select: { deletedAt: true } });
  if (!project?.deletedAt) return;

  await storage.removeAll(projectPrefix(id));
  // In groups, because one huge change would block the tables for others.
  for (;;) {
    const sessions = await prisma.session.findMany({
      where: { projectId: id },
      select: { id: true },
      take: SESSIONS_AT_ONCE,
    });
    if (sessions.length === 0) break;
    await prisma.session.deleteMany({ where: { id: { in: sessions.map((s) => s.id) } } });
  }
  // If a last batch arrived just now, the database refuses this and the job runs again.
  await prisma.project.deleteMany({ where: { id, deletedAt: { not: null } } });
}

/** Safe to run twice, also at the same moment. */
export function deleteMarked(tools: CleanupTools, { kind, id }: DeletionJob): Promise<void> {
  return kind === 'project' ? deleteProject(tools, id) : deleteRecording(tools, id);
}

import { daysBefore } from '@bugreplay/shared';
import { sessionIdOf } from '@bugreplay/storage';
import type { CleanupTools } from './delete-marked.ts';

/**
 * Removes files that no recording uses. They are left behind when saving fails after the upload.
 *
 * A file is stored before its row, so a new file without a row is normal. Only files that are older
 * than a day are looked at, and only those whose names are ours.
 */
export async function sweepFiles({ prisma, storage }: CleanupTools, now: Date): Promise<number> {
  const before = daysBefore(now, 1);
  let removed = 0;
  for await (const files of storage.listFiles('projects/')) {
    const old = files.filter((file) => file.lastModified < before && sessionIdOf(file.key));
    if (old.length === 0) continue;
    const chunks = await prisma.chunk.findMany({
      where: { sessionId: { in: [...new Set(old.map((file) => sessionIdOf(file.key)!))] } },
      select: { s3Key: true },
    });
    const used = new Set(chunks.map((chunk) => chunk.s3Key));
    const unused = old.map((file) => file.key).filter((key) => !used.has(key));
    await storage.removeFiles(unused);
    removed += unused.length;
  }
  return removed;
}

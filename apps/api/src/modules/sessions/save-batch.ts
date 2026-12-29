import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import type { PrismaClient } from '@bugreplay/db';
import type { IngestBatch } from '@bugreplay/shared';
import { chunkKey, type ChunkStorage } from '@bugreplay/storage';
import { AppError } from '../../lib/app-error.ts';
import { measureActivity } from './activity.ts';
import { browserName } from './browser-name.ts';

const gzipAsync = promisify(gzip);

export interface ReceivedBatch {
  projectId: string;
  batch: IngestBatch;
  /** The batch as it arrived. */
  body: Buffer;
  isCompressed: boolean;
  userAgent: string | undefined;
}

/** Resolves to false if the recording was deleted. Then nothing is saved. */
export type SaveBatch = (received: ReceivedBatch) => Promise<boolean>;

const taken = () =>
  new AppError('session_taken', 'This session id is already used by another project');

export function createSaveBatch(prisma: PrismaClient, storage: ChunkStorage): SaveBatch {
  /**
   * Saves a batch once. The SDK sends a batch again when it did not see our answer, so every step must
   * be safe to repeat.
   *
   * The file is stored before the rows. If something fails in between, a file without a row is left,
   * and the next attempt adds the row. The other order could leave a row without a file, which would
   * break the replay.
   */
  return async function saveBatch({ projectId, batch, body, isCompressed, userAgent }) {
    const { sessionId, seq } = batch;
    const session = await prisma.session.findUnique({
      where: { id: sessionId },
      select: {
        projectId: true,
        deletedAt: true,
        chunks: { where: { seq }, select: { seq: true } },
      },
    });
    if (session && session.projectId !== projectId) throw taken();
    // Before the upload, so late batches of a deleted recording leave no file.
    if (session?.deletedAt) return false;
    if (session && session.chunks.length > 0) return true;

    const s3Key = chunkKey(projectId, sessionId, seq);
    const file = isCompressed ? body : await gzipAsync(body);
    const bytes = await storage.putOnce(s3Key, file, 'application/gzip');

    const now = new Date();
    // PostgreSQL cannot store a zero byte.
    const startUrl = batch.url.replaceAll('\0', '');
    return prisma.$transaction(async (tx) => {
      await tx.session.createMany({
        data: {
          id: sessionId,
          projectId,
          startUrl,
          browser: browserName(userAgent),
          startedAt: now,
          lastSeenAt: now,
        },
        skipDuplicates: true,
      });
      const { count } = await tx.session.updateMany({
        // Since the first check, another project may have created the session, or someone deleted it.
        where: { id: sessionId, projectId, deletedAt: null },
        // The first batch can arrive after the second one, and only it knows the first page.
        data: { lastSeenAt: now, ...(seq === 0 && { startUrl }) },
      });
      if (count === 0) {
        const mine = await tx.session.count({ where: { id: sessionId, projectId } });
        if (mine === 0) throw taken();
        return false;
      }
      await tx.chunk.createMany({
        data: { sessionId, seq, s3Key, bytes, ...measureActivity(batch.events) },
        skipDuplicates: true,
      });
      return true;
    });
  };
}

import type { PrismaClient } from '@bugreplay/db';
import type { ChunkList, SessionSummary } from '@bugreplay/shared';
import { AppError } from '../../lib/app-error.ts';
import type { ChunkStorage } from '../../lib/storage.ts';

export const CHUNKS_PER_PAGE = 200;
const DOWNLOAD_SECONDS = 5 * 60;

export type RecordingReader = ReturnType<typeof createRecordingReader>;

/**
 * Reads one recording, for members and for people with a link. It does not check access, so every
 * caller must do that first, through project-access.ts.
 */
export function createRecordingReader(prisma: PrismaClient, storage: ChunkStorage) {
  return {
    async getDetails(sessionId: string): Promise<SessionSummary> {
      const session = await prisma.session.findUnique({
        where: { id: sessionId },
        select: { id: true, startedAt: true, lastSeenAt: true, startUrl: true, browser: true },
      });
      if (!session) throw new AppError('not_found', 'Recording not found');
      return {
        ...session,
        startedAt: session.startedAt.toISOString(),
        lastSeenAt: session.lastSeenAt.toISOString(),
      };
    },

    /** Links to the files of one recording, in order. They work without a login, so they end soon. */
    async listChunks(sessionId: string, after = -1): Promise<ChunkList> {
      const rows = await prisma.chunk.findMany({
        where: { sessionId, seq: { gt: after } },
        select: { seq: true, bytes: true, s3Key: true },
        orderBy: { seq: 'asc' },
        take: CHUNKS_PER_PAGE + 1,
      });
      const page = rows.slice(0, CHUNKS_PER_PAGE);
      const chunks = await Promise.all(
        page.map(async ({ seq, bytes, s3Key }) => ({
          seq,
          bytes,
          url: await storage.signedDownloadUrl(s3Key, DOWNLOAD_SECONDS),
        })),
      );
      return {
        chunks,
        nextAfter: rows.length > CHUNKS_PER_PAGE ? (page.at(-1)?.seq ?? null) : null,
      };
    },
  };
}

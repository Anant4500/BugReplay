import type { PrismaClient } from '@bugreplay/db';
import type { ChunkList, SessionDetail, SessionList, SessionQuery } from '@bugreplay/shared';
import { decodeCursor, encodeCursor } from '../../lib/cursor.ts';
import type { ChunkStorage } from '../../lib/storage.ts';
import type { ProjectAccess } from '../projects/project-access.ts';

export const SESSIONS_PER_PAGE = 25;
export const CHUNKS_PER_PAGE = 200;
const DOWNLOAD_SECONDS = 5 * 60;

/** Without this, "%" and "_" in the search text would match anything. */
const escapeLike = (text: string) => text.replace(/[\\%_]/g, '\\$&');

export type SessionsService = ReturnType<typeof createSessionsService>;

export function createSessionsService(
  prisma: PrismaClient,
  storage: ChunkStorage,
  access: ProjectAccess,
) {
  return {
    /** Newest first. The cursor names the last row seen, so new recordings do not shift the pages. */
    async listSessions(
      userId: string,
      projectId: string,
      { from, search, cursor }: SessionQuery,
    ): Promise<SessionList> {
      await access.requireMember(userId, projectId);
      const last = cursor === undefined ? undefined : decodeCursor(cursor);
      const rows = await prisma.session.findMany({
        where: {
          projectId,
          ...(from && { startedAt: { gte: new Date(from) } }),
          ...(search && { startUrl: { contains: escapeLike(search), mode: 'insensitive' } }),
          ...(last && {
            OR: [{ startedAt: { lt: last.time } }, { startedAt: last.time, id: { lt: last.id } }],
          }),
        },
        select: { id: true, startedAt: true, lastSeenAt: true, startUrl: true, browser: true },
        orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
        // One more than a page, to see whether there is a next one.
        take: SESSIONS_PER_PAGE + 1,
      });
      const page = rows.slice(0, SESSIONS_PER_PAGE);
      const end = rows.length > SESSIONS_PER_PAGE ? page.at(-1) : undefined;
      return {
        sessions: page.map(({ startedAt, lastSeenAt, ...session }) => ({
          ...session,
          startedAt: startedAt.toISOString(),
          lastSeenAt: lastSeenAt.toISOString(),
        })),
        nextCursor: end ? encodeCursor({ time: end.startedAt, id: end.id }) : null,
      };
    },

    async getSession(userId: string, sessionId: string): Promise<SessionDetail> {
      await access.requireSessionMember(userId, sessionId);
      const { startedAt, lastSeenAt, ...session } = await prisma.session.findUniqueOrThrow({
        where: { id: sessionId },
        select: {
          id: true,
          projectId: true,
          startedAt: true,
          lastSeenAt: true,
          startUrl: true,
          browser: true,
        },
      });
      return {
        ...session,
        startedAt: startedAt.toISOString(),
        lastSeenAt: lastSeenAt.toISOString(),
      };
    },

    /** Links to the files of one recording, in order. They work without a login, so they end soon. */
    async listChunks(userId: string, sessionId: string, after = -1): Promise<ChunkList> {
      await access.requireSessionMember(userId, sessionId);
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

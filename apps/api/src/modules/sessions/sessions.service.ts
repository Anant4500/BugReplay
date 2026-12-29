import type { PrismaClient } from '@bugreplay/db';
import type { ChunkList, SessionDetail, SessionList, SessionQuery } from '@bugreplay/shared';
import { decodeCursor, encodeCursor } from '../../lib/cursor.ts';
import type { ProjectAccess } from '../projects/project-access.ts';
import type { RecordingReader } from './recording-reader.ts';

export const SESSIONS_PER_PAGE = 25;

/** Without this, "%" and "_" in the search text would match anything. */
const escapeLike = (text: string) => text.replace(/[\\%_]/g, '\\$&');

export type SessionsService = ReturnType<typeof createSessionsService>;

export function createSessionsService(
  prisma: PrismaClient,
  access: ProjectAccess,
  reader: RecordingReader,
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
      const projectId = await access.requireSessionMember(userId, sessionId);
      const [details, share] = await Promise.all([
        reader.getDetails(sessionId),
        prisma.share.findFirst({
          where: { sessionId, expiresAt: { gt: new Date() } },
          select: { expiresAt: true },
        }),
      ]);
      return {
        ...details,
        projectId,
        share: share && { expiresAt: share.expiresAt.toISOString() },
      };
    },

    async listChunks(userId: string, sessionId: string, after?: number): Promise<ChunkList> {
      await access.requireSessionMember(userId, sessionId);
      return reader.listChunks(sessionId, after);
    },
  };
}

import type { PrismaClient } from '@bugreplay/db';
import {
  daysAfter,
  RECORDING_DAYS,
  type ChunkList,
  type SessionDetail,
  type SessionList,
  type SessionQuery,
} from '@bugreplay/shared';
import type { QueueDeletion } from '../../lib/cleanup-queue.ts';
import { decodeCursor, encodeCursor } from '../../lib/cursor.ts';
import type { ProjectAccess } from '../projects/project-access.ts';
import { buildStrip } from './activity.ts';
import type { RecordingReader } from './recording-reader.ts';

export const SESSIONS_PER_PAGE = 25;
/** More would only draw the same bars again. */
const ERRORS_PER_STRIP = 200;

/** Without this, "%" and "_" in the search text would match anything. */
const escapeLike = (text: string) => text.replace(/[\\%_]/g, '\\$&');

export type SessionsService = ReturnType<typeof createSessionsService>;

export function createSessionsService(
  prisma: PrismaClient,
  access: ProjectAccess,
  reader: RecordingReader,
  queueDeletion: QueueDeletion,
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
          deletedAt: null,
          ...(from && { startedAt: { gte: new Date(from) } }),
          ...(search && { startUrl: { contains: escapeLike(search), mode: 'insensitive' } }),
          ...(last && {
            OR: [{ startedAt: { lt: last.time } }, { startedAt: last.time, id: { lt: last.id } }],
          }),
        },
        select: {
          id: true,
          startedAt: true,
          lastSeenAt: true,
          startUrl: true,
          browser: true,
          chunks: { select: { startedAt: true, activity: true } },
          errors: { select: { occurredAt: true }, take: ERRORS_PER_STRIP },
        },
        orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
        // One more than a page, to see whether there is a next one.
        take: SESSIONS_PER_PAGE + 1,
      });
      const page = rows.slice(0, SESSIONS_PER_PAGE);
      const end = rows.length > SESSIONS_PER_PAGE ? page.at(-1) : undefined;
      return {
        sessions: page.map(({ startedAt, lastSeenAt, chunks, errors, ...session }) => ({
          ...session,
          strip: buildStrip(
            chunks,
            errors.map((error) => error.occurredAt),
          ),
          startedAt: startedAt.toISOString(),
          lastSeenAt: lastSeenAt.toISOString(),
        })),
        nextCursor: end ? encodeCursor({ time: end.startedAt, id: end.id }) : null,
      };
    },

    async getSession(userId: string, sessionId: string): Promise<SessionDetail> {
      const projectId = await access.requireSessionMember(userId, sessionId);
      const [role, details, share] = await Promise.all([
        access.requireMember(userId, projectId),
        reader.getDetails(sessionId),
        prisma.share.findFirst({
          where: { sessionId, expiresAt: { gt: new Date() } },
          select: { expiresAt: true },
        }),
      ]);
      return {
        ...details,
        projectId,
        keptUntil: daysAfter(new Date(details.startedAt), RECORDING_DAYS).toISOString(),
        canDelete: role === 'owner',
        share: share && { expiresAt: share.expiresAt.toISOString() },
      };
    },

    /** Hides the recording at once. The worker then removes its files and its data. */
    async deleteSession(userId: string, sessionId: string): Promise<void> {
      const projectId = await access.requireSessionMember(userId, sessionId);
      await access.requireOwner(userId, projectId);
      await prisma.session.updateMany({
        where: { id: sessionId, deletedAt: null },
        data: { deletedAt: new Date() },
      });
      await queueDeletion({ kind: 'recording', id: sessionId });
    },

    async listChunks(userId: string, sessionId: string, after?: number): Promise<ChunkList> {
      await access.requireSessionMember(userId, sessionId);
      return reader.listChunks(sessionId, after);
    },
  };
}

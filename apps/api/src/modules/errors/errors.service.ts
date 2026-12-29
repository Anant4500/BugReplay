import type { PrismaClient } from '@bugreplay/db';
import type {
  ErrorDetail,
  ErrorList,
  ErrorQuery,
  ErrorStatus,
  ErrorSummary,
} from '@bugreplay/shared';
import { decodeCursor, encodeCursor } from '../../lib/cursor.ts';
import type { ProjectAccess } from '../projects/project-access.ts';
import { errorFile } from './error-file.ts';

export const ERRORS_PER_PAGE = 25;
const SESSIONS_SHOWN = 20;
/** Enough to find 20 different visits, even if one visitor hit the error many times. */
const EVENTS_SEARCHED = 500;

export const summaryFields = {
  id: true,
  type: true,
  message: true,
  // Only to find the file. A list never contains it.
  stack: true,
  count: true,
  status: true,
  firstSeenAt: true,
  lastSeenAt: true,
} as const;

type ErrorRow = Omit<ErrorSummary, 'file' | 'firstSeenAt' | 'lastSeenAt'> & {
  stack: string;
  firstSeenAt: Date;
  lastSeenAt: Date;
};

export const toErrorSummary = ({ stack, ...row }: ErrorRow): ErrorSummary => ({
  ...row,
  file: errorFile(stack),
  firstSeenAt: row.firstSeenAt.toISOString(),
  lastSeenAt: row.lastSeenAt.toISOString(),
});

export type ErrorsService = ReturnType<typeof createErrorsService>;

export function createErrorsService(prisma: PrismaClient, access: ProjectAccess) {
  async function getError(userId: string, errorId: string): Promise<ErrorDetail> {
    await access.requireErrorMember(userId, errorId);
    const [group, events, [visits]] = await Promise.all([
      prisma.errorGroup.findUniqueOrThrow({
        where: { id: errorId },
        select: { ...summaryFields, projectId: true },
      }),
      prisma.errorEvent.findMany({
        where: { groupId: errorId, session: { deletedAt: null } },
        select: {
          sessionId: true,
          occurredAt: true,
          receivedAt: true,
          session: { select: { startUrl: true, browser: true } },
        },
        orderBy: { receivedAt: 'desc' },
        take: EVENTS_SEARCHED,
      }),
      prisma.$queryRaw<{ count: number }[]>`
        SELECT count(DISTINCT session_id)::int AS count
        FROM error_events
        JOIN sessions ON sessions.id = session_id
        WHERE group_id = ${errorId}::uuid AND sessions.deleted_at IS NULL`,
    ]);

    const latest = new Map<string, (typeof events)[number]>();
    for (const event of events) {
      if (!latest.has(event.sessionId)) latest.set(event.sessionId, event);
    }
    return {
      ...toErrorSummary(group),
      projectId: group.projectId,
      stack: group.stack,
      sessionCount: visits?.count ?? 0,
      sessions: [...latest.values()].slice(0, SESSIONS_SHOWN).map((event) => ({
        sessionId: event.sessionId,
        ...event.session,
        occurredAt: event.occurredAt.toISOString(),
        receivedAt: event.receivedAt.toISOString(),
      })),
    };
  }

  return {
    getError,

    /** The latest first, so an error that happens now is at the top. */
    async listErrors(
      userId: string,
      projectId: string,
      { status, cursor }: ErrorQuery,
    ): Promise<ErrorList> {
      await access.requireMember(userId, projectId);
      const last = cursor === undefined ? undefined : decodeCursor(cursor);
      const rows = await prisma.errorGroup.findMany({
        where: {
          projectId,
          ...(status && { status }),
          ...(last && {
            OR: [{ lastSeenAt: { lt: last.time } }, { lastSeenAt: last.time, id: { lt: last.id } }],
          }),
        },
        select: summaryFields,
        orderBy: [{ lastSeenAt: 'desc' }, { id: 'desc' }],
        take: ERRORS_PER_PAGE + 1,
      });
      const page = rows.slice(0, ERRORS_PER_PAGE);
      const end = rows.length > ERRORS_PER_PAGE ? page.at(-1) : undefined;
      return {
        errors: page.map(toErrorSummary),
        nextCursor: end ? encodeCursor({ time: end.lastSeenAt, id: end.id }) : null,
      };
    },

    async setStatus(userId: string, errorId: string, status: ErrorStatus): Promise<ErrorDetail> {
      await access.requireErrorMember(userId, errorId);
      await prisma.errorGroup.update({ where: { id: errorId }, data: { status } });
      return getError(userId, errorId);
    },
  };
}

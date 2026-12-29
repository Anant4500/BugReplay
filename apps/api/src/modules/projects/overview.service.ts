import type { PrismaClient } from '@bugreplay/db';
import { daysBefore, OVERVIEW_DAYS, type Overview } from '@bugreplay/shared';
import { summaryFields, toErrorSummary } from '../errors/errors.service.ts';
import type { ProjectAccess } from './project-access.ts';

export type OverviewService = ReturnType<typeof createOverviewService>;

export function createOverviewService(prisma: PrismaClient, access: ProjectAccess) {
  return {
    /** What a developer wants to know first: is something new broken, and how many visits had errors? */
    async getOverview(userId: string, projectId: string, timeZone: string): Promise<Overview> {
      await access.requireMember(userId, projectId);
      const now = new Date();
      // Sweden writes dates like the database does: 2026-12-30.
      const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short' });
      const lastDays = Array.from({ length: OVERVIEW_DAYS }, (_, i) =>
        dayFormat.format(daysBefore(now, OVERVIEW_DAYS - 1 - i)),
      );
      const isNew = {
        projectId,
        status: 'open' as const,
        firstSeenAt: { gt: daysBefore(now, 1) },
      };

      const [rows, openErrors, newErrors, topNewError] = await Promise.all([
        prisma.$queryRaw<{ day: string; recordings: number; withError: number }[]>`
          SELECT to_char(started_at AT TIME ZONE ${timeZone}::text, 'YYYY-MM-DD') AS day,
                 count(*)::int AS recordings,
                 (count(*) FILTER (WHERE EXISTS (
                   SELECT 1 FROM error_events WHERE session_id = sessions.id
                 )))::int AS "withError"
          FROM sessions
          WHERE project_id = ${projectId}::uuid
            AND deleted_at IS NULL
            AND started_at > ${daysBefore(now, OVERVIEW_DAYS + 1)}
          GROUP BY day`,
        prisma.errorGroup.count({ where: { projectId, status: 'open' } }),
        prisma.errorGroup.count({ where: isNew }),
        prisma.errorGroup.findFirst({
          where: isNew,
          select: summaryFields,
          orderBy: [{ count: 'desc' }, { lastSeenAt: 'desc' }],
        }),
      ]);

      const byDay = new Map(rows.map((row) => [row.day, row]));
      return {
        days: lastDays.map((day) => ({
          day,
          recordings: byDay.get(day)?.recordings ?? 0,
          withError: byDay.get(day)?.withError ?? 0,
        })),
        openErrors,
        newErrors,
        topNewError: topNewError && toErrorSummary(topNewError),
      };
    },
  };
}

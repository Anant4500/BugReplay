import type { PrismaClient } from '@bugreplay/db';
import type { Strip } from '@bugreplay/shared';
import { buildStrip, type Activity } from './activity.ts';

/** A normal hour has about 720. A longer visit gets the strip of its beginning. */
export const PARTS_PER_STRIP = 1000;
/** A visit lasts one hour at most, so this much only exists in made-up ones. */
export const SECONDS_PER_STRIP = 2 * 60 * 60;
/** More would only draw the same bars again. */
export const ERRORS_PER_STRIP = 200;

/**
 * Reads what the strips of these visits need. Written in SQL, because Prisma's own "take" inside a list
 * loads every row and cuts afterwards. A few made-up visits with thousands of parts would then fill the
 * server's memory each time someone opens the list.
 */
export async function readStripRows(prisma: PrismaClient, sessionIds: string[]) {
  const [parts, errors] = await Promise.all([
    prisma.$queryRaw<(Activity & { sessionId: string })[]>`
      SELECT "sessionId", "startedAt", activity FROM unnest(${sessionIds}::uuid[]) AS visit (id)
      CROSS JOIN LATERAL (
        SELECT session_id AS "sessionId", started_at AS "startedAt", activity,
               sum(cardinality(activity)) OVER (ORDER BY seq) AS seconds
        FROM chunks WHERE session_id = visit.id ORDER BY seq LIMIT ${PARTS_PER_STRIP}
      ) AS part WHERE seconds <= ${SECONDS_PER_STRIP}`,
    prisma.$queryRaw<{ sessionId: string; occurredAt: Date }[]>`
      SELECT error.* FROM unnest(${sessionIds}::uuid[]) AS visit (id)
      CROSS JOIN LATERAL (
        SELECT session_id AS "sessionId", occurred_at AS "occurredAt"
        FROM error_events WHERE session_id = visit.id ORDER BY seq, position LIMIT ${ERRORS_PER_STRIP}
      ) AS error`,
  ]);
  return { parts, errors };
}

/** The strips of several visits, by the id of the visit. The caller must have checked access to them. */
export async function loadStrips(
  prisma: PrismaClient,
  sessionIds: string[],
): Promise<Map<string, Strip | null>> {
  const { parts, errors } = await readStripRows(prisma, sessionIds);
  const partsOf = Map.groupBy(parts, ({ sessionId }) => sessionId);
  const errorsOf = Map.groupBy(errors, ({ sessionId }) => sessionId);
  return new Map(
    sessionIds.map((id) => [
      id,
      buildStrip(
        partsOf.get(id) ?? [],
        (errorsOf.get(id) ?? []).map(({ occurredAt }) => occurredAt),
      ),
    ]),
  );
}

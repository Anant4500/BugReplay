import { z } from 'zod';

const DAY_MS = 24 * 60 * 60_000;

/** Recordings are deleted after this time. Privacy rules ask for keeping data only as long as needed. */
export const RECORDING_DAYS = 14;
/** Errors are deleted this long after they last happened. */
export const ERROR_DAYS = 90;

export const daysBefore = (time: Date, days: number) => new Date(time.getTime() - days * DAY_MS);
export const daysAfter = (time: Date, days: number) => daysBefore(time, -days);

export const CLEANUP_QUEUE = 'cleanup';

/** Something that is already marked as deleted, and whose data must now be removed. */
export const deletionJobSchema = z.object({
  kind: z.enum(['recording', 'project']),
  id: z.uuid(),
});

export type DeletionJob = z.infer<typeof deletionJobSchema>;

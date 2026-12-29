import { z } from 'zod';
import { errorSummarySchema } from './error-groups.ts';

export const OVERVIEW_DAYS = 14;

const isTimeZone = (name: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: name });
    return true;
  } catch {
    return false;
  }
};

export const overviewQuerySchema = z.object({
  /** The viewer's time zone, such as "Asia/Kolkata". It decides when a day starts. */
  timeZone: z
    .string()
    .max(100)
    // PostgreSQL reads offsets such as "+05:30" the other way round, so only names are allowed.
    .regex(/^[A-Za-z][\w+/-]*$/, 'Use a time zone such as Asia/Kolkata')
    .refine(isTimeZone, 'This time zone does not exist')
    .default('UTC'),
});

export const overviewSchema = z.object({
  /** One entry for each of the last days, the oldest first, also for days without a visit. */
  days: z.array(
    z.object({
      /** Such as "2026-12-30". */
      day: z.iso.date(),
      recordings: z.number().int(),
      /** How many of them contain an error. */
      withError: z.number().int(),
    }),
  ),
  openErrors: z.number().int(),
  /** Open errors that happened for the first time in the last 24 hours. */
  newErrors: z.number().int(),
  /** The one of them that happened most often. */
  topNewError: errorSummarySchema.nullable(),
});

export type Overview = z.infer<typeof overviewSchema>;

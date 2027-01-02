import { z } from 'zod';

export const MAX_STRIP_BARS = 60;

/** How busy a visit was from its start to its end, and where it broke. */
export const stripSchema = z.object({
  /** Heights from 0 to 100. */
  bars: z.array(z.number().int().min(0).max(100)).max(MAX_STRIP_BARS),
  /** The positions of the bars with an error. */
  errors: z.array(z.number().int().min(0)),
});

export type Strip = z.infer<typeof stripSchema>;

/**
 * Turns counts into heights. The square root keeps calm moments visible beside one very busy one, such
 * as fast scrolling.
 */
export function toHeights(counts: number[]): number[] {
  const most = counts.reduce((highest, count) => Math.max(highest, count), 1);
  return counts.map((count) => Math.round(Math.sqrt(count / most) * 100));
}

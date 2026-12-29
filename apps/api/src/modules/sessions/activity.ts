import {
  isVisitorAction,
  MAX_STRIP_BARS,
  toHeights,
  type IngestBatch,
  type Strip,
} from '@bugreplay/shared';

/** A batch covers a few seconds. Longer ones have wrong times, or a computer was asleep. */
const MAX_SECONDS = 120;
/** The SDK ends a session after one hour. */
const MAX_VISIT_MS = 2 * 60 * 60_000;
const MAX_COUNT = 1000;
/** The year 2100. Dates far after it cannot be stored. */
const LATEST_TIME = Date.UTC(2100, 0);

export interface Activity {
  /** The time of the first event, by the visitor's clock. */
  startedAt: Date | null;
  /** The number of actions in each second after that. */
  activity: number[];
}

/** Counts the visitor's actions, and nothing about what they were. */
export function measureActivity(events: IngestBatch['events']): Activity {
  const start = events[0]?.timestamp;
  if (start === undefined || start > LATEST_TIME) return { startedAt: null, activity: [] };
  const activity: number[] = [];
  for (const event of events) {
    const second = Math.floor((event.timestamp - start) / 1000);
    if (second < 0 || second >= MAX_SECONDS) continue;
    while (activity.length <= second) activity.push(0);
    if (isVisitorAction(event)) activity[second] = Math.min(activity[second]! + 1, MAX_COUNT);
  }
  return { startedAt: new Date(start), activity };
}

/** Draws the parts of one visit as one strip, or returns null if nothing was measured. */
export function buildStrip(parts: Activity[], errorTimes: Date[]): Strip | null {
  const known = parts.flatMap(({ startedAt, activity }) =>
    startedAt ? [{ start: startedAt.getTime(), activity }] : [],
  );
  if (known.length === 0) return null;
  const start = known.reduce((first, part) => Math.min(first, part.start), Infinity);
  // A clock that jumps would otherwise press the whole visit into one bar.
  const visit = known.filter((part) => part.start - start <= MAX_VISIT_MS);
  const end = visit.reduce(
    (last, part) => Math.max(last, part.start + part.activity.length * 1000),
    start + 1000,
  );
  const count = Math.min(Math.max(Math.ceil((end - start) / 1000), 1), MAX_STRIP_BARS);
  const barAt = (time: number) =>
    Math.min(Math.max(Math.floor(((time - start) / (end - start)) * count), 0), count - 1);

  const counts = Array<number>(count).fill(0);
  for (const part of visit) {
    part.activity.forEach((actions, second) => {
      counts[barAt(part.start + second * 1000)]! += actions;
    });
  }
  const errors = [...new Set(errorTimes.map((time) => barAt(time.getTime())))];
  return { bars: toHeights(counts), errors: errors.sort((a, b) => a - b) };
}

/** A part without any action is quiet after this long. */
const QUIET_MS = 5000;
/** Shown before and after a jump, so the viewer sees how an action ended and how the next one starts. */
const MARGIN_MS = 1000;

/** The position of the first time that is later than `timeMs`. The times must be sorted. */
function firstAfter(times: number[], timeMs: number): number {
  let low = 0;
  let high = times.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (times[middle]! <= timeMs) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** Where to continue if this moment is inside a quiet part, or null to keep playing. */
export function findJump(actionTimes: number[], timeMs: number, durationMs: number): number | null {
  const index = firstAfter(actionTimes, timeMs);
  const previous = actionTimes[index - 1] ?? 0;
  const next = actionTimes[index] ?? durationMs;
  const target = next - MARGIN_MS;
  const isQuiet = next - previous > QUIET_MS && timeMs >= previous + MARGIN_MS;
  return isQuiet && target > timeMs ? target : null;
}

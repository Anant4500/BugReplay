/** Writes a moment of a recording the way video players do, such as "1:05". */
export function formatClock(timeMs: number): string {
  const seconds = Math.floor(timeMs / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

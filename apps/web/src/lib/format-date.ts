const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const agoFormat = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

/** Writes a date in the user's own language and time zone. */
export const formatDate = (isoDate: string): string => dateFormat.format(new Date(isoDate));

const units = [
  ['day', 24 * 60 * 60],
  ['hour', 60 * 60],
  ['minute', 60],
] as const;

/** Such as "2 minutes ago" or "yesterday". */
export function formatAgo(isoDate: string, now = Date.now()): string {
  const seconds = Math.max(0, (now - Date.parse(isoDate)) / 1000);
  for (const [unit, size] of units) {
    if (seconds >= size) return agoFormat.format(-Math.floor(seconds / size), unit);
  }
  return 'just now';
}

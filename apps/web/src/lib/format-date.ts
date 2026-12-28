const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** Writes a date in the user's own language and time zone. */
export const formatDate = (isoDate: string): string => dateFormat.format(new Date(isoDate));

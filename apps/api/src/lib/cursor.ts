import { z } from 'zod';
import { AppError } from './app-error.ts';

/** The last row of a page, for lists that are sorted by a time and then by id. */
export interface Cursor {
  time: Date;
  id: string;
}

const cursorSchema = z.tuple([z.iso.datetime(), z.uuid()]);

const encodeCursor = ({ time, id }: Cursor): string =>
  Buffer.from(JSON.stringify([time.toISOString(), id])).toString('base64url');

export function decodeCursor(cursor: string): Cursor {
  try {
    const [time, id] = cursorSchema.parse(JSON.parse(Buffer.from(cursor, 'base64url').toString()));
    return { time: new Date(time), id };
  } catch {
    throw new AppError('invalid_input', 'The cursor is not valid');
  }
}

/** Cuts a list to one page. The query must ask for one row more, to see whether there is a next page. */
export function toPage<T extends { id: string }>(
  rows: T[],
  size: number,
  timeOf: (row: T) => Date,
): { page: T[]; nextCursor: string | null } {
  const page = rows.slice(0, size);
  const end = rows.length > size ? page.at(-1) : undefined;
  return { page, nextCursor: end ? encodeCursor({ time: timeOf(end), id: end.id }) : null };
}

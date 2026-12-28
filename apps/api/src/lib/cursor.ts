import { z } from 'zod';
import { AppError } from './app-error.ts';

/** The last row of a page, for lists that are sorted by a time and then by id. */
export interface Cursor {
  time: Date;
  id: string;
}

const cursorSchema = z.tuple([z.iso.datetime(), z.uuid()]);

export const encodeCursor = ({ time, id }: Cursor): string =>
  Buffer.from(JSON.stringify([time.toISOString(), id])).toString('base64url');

export function decodeCursor(cursor: string): Cursor {
  try {
    const [time, id] = cursorSchema.parse(JSON.parse(Buffer.from(cursor, 'base64url').toString()));
    return { time: new Date(time), id };
  } catch {
    throw new AppError('invalid_input', 'The cursor is not valid');
  }
}

import { z } from 'zod';

/** Checked before a query, because PostgreSQL fails on an id that is not a UUID. */
export const isUuid = (id: string): boolean => z.uuid().safeParse(id).success;

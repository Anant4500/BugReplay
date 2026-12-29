import { z } from 'zod';
import { stripSchema } from './strip.ts';

export const sessionSummarySchema = z.object({
  id: z.uuid(),
  startedAt: z.iso.datetime(),
  lastSeenAt: z.iso.datetime(),
  /** The first page of the visit, without its private parts. */
  startUrl: z.string(),
  browser: z.string(),
});

export const sessionDetailSchema = sessionSummarySchema.extend({
  projectId: z.uuid(),
  /** When it is deleted automatically. */
  keptUntil: z.iso.datetime(),
  /** Whether the user who asked may delete it. */
  canDelete: z.boolean(),
  /** The recording's link for people without an account, or null if none works. */
  share: z.object({ expiresAt: z.iso.datetime() }).nullable(),
});

export const sessionListSchema = z.object({
  sessions: z.array(
    sessionSummarySchema.extend({
      /** Null for recordings from before activity was measured. */
      strip: stripSchema.nullable(),
    }),
  ),
  /** Send it back as `cursor` to get the next page. Null on the last page. */
  nextCursor: z.string().nullable(),
});

export const sessionQuerySchema = z.object({
  from: z.iso.datetime('Use a date such as 2026-12-28T00:00:00Z').optional(),
  /** Part of the first page's address. */
  search: z
    .string()
    .trim()
    .max(200, 'Use at most 200 characters')
    // PostgreSQL cannot read a zero byte.
    .refine((text) => !text.includes('\0'), 'This text contains an invalid character')
    .optional(),
  cursor: z.string().max(200).optional(),
});

export const chunkQuerySchema = z.object({
  /** Only chunks after this number. */
  after: z.coerce.number().int().min(0).optional(),
});

export const chunkListSchema = z.object({
  /** In the order they were recorded. Each address works for a few minutes. */
  chunks: z.array(z.object({ seq: z.number().int(), bytes: z.number().int(), url: z.string() })),
  /** Send it back as `after` to get the next chunks. Null at the end. */
  nextAfter: z.number().int().nullable(),
});

export type SessionSummary = z.infer<typeof sessionSummarySchema>;
export type SessionDetail = z.infer<typeof sessionDetailSchema>;
export type SessionListItem = SessionList['sessions'][number];
export type SessionList = z.infer<typeof sessionListSchema>;
export type SessionQuery = z.output<typeof sessionQuerySchema>;
export type ChunkList = z.infer<typeof chunkListSchema>;

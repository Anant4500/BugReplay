import { z } from 'zod';
import { sessionSummarySchema } from './sessions.ts';

export const SHARE_DAYS = [1, 7, 30] as const;

export const createShareSchema = z.strictObject({ days: z.literal(SHARE_DAYS) });

/** The only answer that contains the token. The server keeps just a hash of it. */
export const newShareSchema = z.object({ token: z.string(), expiresAt: z.iso.datetime() });

/** What someone with a link may know about a recording. No ids, and nothing about the project. */
export const sharedRecordingSchema = sessionSummarySchema
  .omit({ id: true })
  .extend({ expiresAt: z.iso.datetime() });

export type ShareDays = (typeof SHARE_DAYS)[number];
export type NewShare = z.infer<typeof newShareSchema>;
export type SharedRecording = z.infer<typeof sharedRecordingSchema>;

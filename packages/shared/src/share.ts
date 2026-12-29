import { z } from 'zod';
import { RECORDING_DAYS } from './retention.ts';
import { sessionSummarySchema } from './sessions.ts';

/** Not longer than a recording is kept. */
export const SHARE_DAYS = [1, 7, RECORDING_DAYS] as const;

export const createShareSchema = z.strictObject({ days: z.literal(SHARE_DAYS) });

/** The visit that a visitor of the demo shop wants to watch. Its id is random, so only they know it. */
export const createDemoReplaySchema = z.strictObject({ sessionId: z.uuid() });

/** The only answer that contains the token. The server keeps just a hash of it. */
export const newShareSchema = z.object({ token: z.string(), expiresAt: z.iso.datetime() });

/** What someone with a link may know about a recording. No ids, and nothing about the project. */
export const sharedRecordingSchema = sessionSummarySchema
  .omit({ id: true })
  .extend({ expiresAt: z.iso.datetime() });

export type ShareDays = (typeof SHARE_DAYS)[number];
export type NewShare = z.infer<typeof newShareSchema>;
export type SharedRecording = z.infer<typeof sharedRecordingSchema>;

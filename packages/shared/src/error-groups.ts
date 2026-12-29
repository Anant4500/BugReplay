import { z } from 'zod';
import { errorRecordSchema } from './ingest.ts';

export const ERROR_QUEUE = 'errors';
export const ALERT_QUEUE = 'alerts';

export const sendAlertJobSchema = z.object({ alertId: z.uuid() });

/** Work for the worker: the errors of one batch. */
export const groupErrorsJobSchema = z.object({
  projectId: z.uuid(),
  sessionId: z.uuid(),
  seq: z.number().int().min(0),
  receivedAt: z.iso.datetime(),
  errors: z.array(errorRecordSchema).min(1),
});

export const errorStatusSchema = z.enum(['open', 'resolved', 'ignored']);

export const errorSummarySchema = z.object({
  id: z.uuid(),
  type: z.string(),
  message: z.string(),
  /** Where it happened, such as "checkout.js", if the stack says so. */
  file: z.string().nullable(),
  count: z.number().int(),
  status: errorStatusSchema,
  firstSeenAt: z.iso.datetime(),
  lastSeenAt: z.iso.datetime(),
});

export const errorListSchema = z.object({
  errors: z.array(errorSummarySchema),
  nextCursor: z.string().nullable(),
});

export const errorDetailSchema = errorSummarySchema.extend({
  projectId: z.uuid(),
  stack: z.string(),
  /** How many visits had this error. */
  sessionCount: z.number().int(),
  /** The latest visits, each one once. */
  sessions: z.array(
    z.object({
      sessionId: z.uuid(),
      startUrl: z.string(),
      browser: z.string(),
      /** The moment by the visitor's clock, which the recording uses too. */
      occurredAt: z.iso.datetime(),
      receivedAt: z.iso.datetime(),
    }),
  ),
});

export const errorQuerySchema = z.object({
  status: errorStatusSchema.optional(),
  cursor: z.string().max(200).optional(),
});

export const updateErrorSchema = z.strictObject({ status: errorStatusSchema });

export type SendAlertJob = z.infer<typeof sendAlertJobSchema>;
export type GroupErrorsJob = z.infer<typeof groupErrorsJobSchema>;
export type ErrorStatus = z.infer<typeof errorStatusSchema>;
export type ErrorSummary = z.infer<typeof errorSummarySchema>;
export type ErrorList = z.infer<typeof errorListSchema>;
export type ErrorDetail = z.infer<typeof errorDetailSchema>;
export type ErrorQuery = z.output<typeof errorQuerySchema>;

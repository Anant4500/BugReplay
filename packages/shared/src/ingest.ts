import { z } from 'zod';
import {
  MAX_CHUNKS_PER_SESSION,
  MAX_ERRORS_PER_BATCH,
  MAX_EVENTS_PER_BATCH,
  MAX_REQUESTS_PER_BATCH,
  MAX_STACK_LENGTH,
  MAX_TEXT_LENGTH,
  MAX_URL_LENGTH,
} from './ingest-limits.ts';

const timeSchema = z.number().int().positive();

/** An rrweb event. Its data has many shapes, and only the replayer needs to understand them. */
const eventSchema = z.looseObject({
  type: z.number().int().min(0).max(20),
  timestamp: timeSchema,
  data: z.unknown(),
});

export const errorRecordSchema = z.object({
  type: z.string().max(200),
  message: z.string().max(MAX_TEXT_LENGTH),
  stack: z.string().max(MAX_STACK_LENGTH),
  at: timeSchema,
});

export const requestRecordSchema = z.object({
  method: z.string().max(20),
  url: z.string().max(MAX_URL_LENGTH),
  /** 0 means that no answer arrived. */
  status: z.number().int().min(0).max(999),
  ms: z.number().int().min(0),
  at: timeSchema,
});

/** One batch from the SDK. `seq` counts up from 0 within a session. */
export const ingestBatchSchema = z.object({
  sessionId: z.uuid(),
  seq: z
    .number()
    .int()
    .min(0)
    .max(MAX_CHUNKS_PER_SESSION - 1),
  url: z.string().max(MAX_URL_LENGTH),
  events: z.array(eventSchema).max(MAX_EVENTS_PER_BATCH),
  errors: z.array(errorRecordSchema).max(MAX_ERRORS_PER_BATCH),
  network: z.array(requestRecordSchema).max(MAX_REQUESTS_PER_BATCH),
});

export type ErrorRecord = z.infer<typeof errorRecordSchema>;
export type RequestRecord = z.infer<typeof requestRecordSchema>;
export type IngestBatch = z.infer<typeof ingestBatchSchema>;

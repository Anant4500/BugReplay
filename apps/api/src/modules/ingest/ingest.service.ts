import type { PrismaClient } from '@bugreplay/db';
import { AppError } from '../../lib/app-error.ts';
import type { QueueErrors } from '../../lib/error-queue.ts';
import type { SaveBatch } from '../sessions/save-batch.ts';
import type { IngestLimits } from './ingest-limits.ts';
import type { IngestUsage } from './ingest-usage.ts';
import { parseBatch, unzip } from './read-batch.ts';

/** Checked before the query: PostgreSQL fails on some characters, such as a zero byte. */
const PUBLIC_KEY = /^pk_[\w-]{1,100}$/;

export type IngestService = ReturnType<typeof createIngestService>;

interface IngestServiceOptions {
  prisma: PrismaClient;
  usage: IngestUsage;
  limits: IngestLimits;
  saveBatch: SaveBatch;
  queueErrors: QueueErrors;
}

interface IncomingBody {
  projectId: string;
  body: Buffer;
  isCompressed: boolean;
  userAgent: string | undefined;
}

export function createIngestService({
  prisma,
  usage,
  limits,
  saveBatch,
  queueErrors,
}: IngestServiceOptions) {
  return {
    /**
     * Finds the project for a key and checks that the website may use it. There is no cache, so a
     * replaced key or a removed website is refused from the next request on.
     */
    async authorize(key: unknown, origin: string | undefined): Promise<string> {
      const project =
        typeof key === 'string' && PUBLIC_KEY.test(key)
          ? await prisma.project.findUnique({
              where: { publicKey: key, deletedAt: null },
              select: { id: true, allowedOrigins: true },
            })
          : null;
      if (!project) throw new AppError('invalid_key', 'This project key does not exist');
      if (!origin || !project.allowedOrigins.includes(origin)) {
        throw new AppError('origin_not_allowed', 'This website is not allowed for the project');
      }
      return project.id;
    },

    async checkDailyLimit(projectId: string): Promise<void> {
      const { bytes, rows } = await usage.getToday(projectId);
      if (bytes >= limits.bytesPerProjectPerDay || rows >= limits.rowsPerProjectPerDay) {
        // Not "rate_limited": the SDK would keep trying all day. This answer makes it stop.
        throw new AppError('daily_limit', 'The project has reached its daily limit');
      }
    },

    async receive({ projectId, body, isCompressed, userAgent }: IncomingBody): Promise<void> {
      // Counted before reading, so broken batches use up the limit too.
      await usage.addToday(projectId, { bytes: body.length, rows: 1 });
      const json = isCompressed ? await unzip(body) : body;
      const thisMinute = await usage.addUnzipped(projectId, json.length);
      if (thisMinute > limits.unzippedBytesPerProjectPerMinute) {
        throw new AppError('rate_limited', 'The project is sending too much data. Try again later');
      }
      const batch = parseBatch(json);
      if (batch.errors.length > 0) await usage.addToday(projectId, { rows: batch.errors.length });
      const isSaved = await saveBatch({ projectId, batch, body, isCompressed, userAgent });
      // A deleted recording. The SDK gets the usual answer, because trying again would not help.
      if (!isSaved) return;

      const { sessionId, seq, errors } = batch;
      if (errors.length > 0) {
        // Also for a batch that was already saved: the last attempt may have failed right here.
        await queueErrors({
          projectId,
          sessionId,
          seq,
          errors,
          receivedAt: new Date().toISOString(),
        });
      }
    },
  };
}

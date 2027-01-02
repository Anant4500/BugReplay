import type { Redis } from 'ioredis';

export interface DailyUsage {
  /** Bytes as they arrived. */
  bytes: number;
  /** Batches and errors, because each of them becomes a row in the database. */
  rows: number;
}

export interface IngestUsage {
  /** What a project has sent today. A day is a UTC day. */
  getToday: (projectId: string) => Promise<DailyUsage>;
  addToday: (projectId: string, usage: Partial<DailyUsage>) => Promise<void>;
  /** Adds unzipped bytes and returns the project's total for the current minute. */
  addUnzipped: (projectId: string, bytes: number) => Promise<number>;
}

export function createIngestUsage(redis: Redis, prefix = 'ingest-usage'): IngestUsage {
  /** Adds to a counter that removes itself, so old ones do not collect in Redis. */
  async function add(key: string, amount: number, seconds: number): Promise<number> {
    const results = await redis.multi().incrby(key, amount).expire(key, seconds).exec();
    const failed = results?.find(([error]) => error)?.[0];
    if (failed) throw failed;
    return Number(results?.[0]?.[1]);
  }

  const now = () => new Date().toISOString();
  const dayKey = (projectId: string) => `${prefix}:${projectId}:${now().slice(0, 10)}`;
  const rowsKey = (projectId: string) => `${dayKey(projectId)}:rows`;
  const minuteKey = (projectId: string) => `${prefix}:${projectId}:${now().slice(0, 16)}`;

  return {
    async getToday(projectId) {
      const [bytes, rows] = await redis.mget(dayKey(projectId), rowsKey(projectId));
      return { bytes: Number(bytes ?? 0), rows: Number(rows ?? 0) };
    },
    async addToday(projectId, { bytes = 0, rows = 0 }) {
      const twoDays = 2 * 24 * 60 * 60;
      await Promise.all([
        bytes > 0 && add(dayKey(projectId), bytes, twoDays),
        rows > 0 && add(rowsKey(projectId), rows, twoDays),
      ]);
    },
    addUnzipped: (projectId, bytes) => add(minuteKey(projectId), bytes, 120),
  };
}

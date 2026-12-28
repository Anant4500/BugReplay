import type { Redis } from 'ioredis';

export interface IngestUsage {
  /** Bytes a project has sent today, as they arrived. A day is a UTC day. */
  getToday: (projectId: string) => Promise<number>;
  addToday: (projectId: string, bytes: number) => Promise<void>;
  /** Adds unzipped bytes and returns the project's total for the current minute. */
  addUnzipped: (projectId: string, bytes: number) => Promise<number>;
}

export function createIngestUsage(redis: Redis, prefix = 'ingest-usage'): IngestUsage {
  /** Adds to a counter that removes itself, so old ones do not collect in Redis. */
  async function add(key: string, bytes: number, seconds: number): Promise<number> {
    const results = await redis.multi().incrby(key, bytes).expire(key, seconds).exec();
    const failed = results?.find(([error]) => error)?.[0];
    if (failed) throw failed;
    return Number(results?.[0]?.[1]);
  }

  const now = () => new Date().toISOString();
  const dayKey = (projectId: string) => `${prefix}:${projectId}:${now().slice(0, 10)}`;
  const minuteKey = (projectId: string) => `${prefix}:${projectId}:${now().slice(0, 16)}`;

  return {
    async getToday(projectId) {
      return Number((await redis.get(dayKey(projectId))) ?? 0);
    },
    async addToday(projectId, bytes) {
      await add(dayKey(projectId), bytes, 2 * 24 * 60 * 60);
    },
    addUnzipped: (projectId, bytes) => add(minuteKey(projectId), bytes, 120),
  };
}

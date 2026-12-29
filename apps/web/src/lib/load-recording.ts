import { chunkListSchema, ingestBatchSchema } from '@bugreplay/shared';
import { buildRecording, type NumberedBatch, type Recording } from './recording.ts';

/** More would risk that the browser closes the tab. */
export const MAX_UNZIPPED_BYTES = 200 * 1024 * 1024;
const DOWNLOADS_AT_ONCE = 6;

export interface LoadedRecording extends Recording {
  /** True if the recording was too large and only its first part was loaded. */
  isCutOff: boolean;
}

/** Asks the API for the next part of the list. Members and people with a link use different routes. */
export type GetChunks = (params: { after?: number }, signal: AbortSignal) => Promise<unknown>;

interface LoadOptions {
  signal: AbortSignal;
  /** Called with the number of parts that are ready. The total is not known at the start. */
  onProgress: (done: number) => void;
  maxBytes?: number;
}

/** A link works for five minutes, so on a slow connection it can end before it is used. */
class LinkExpiredError extends Error {}

async function downloadBatch(
  url: string,
  signal: AbortSignal,
): Promise<{ batch: NumberedBatch['batch'] | null; bytes: number }> {
  const response = await fetch(url, { signal });
  if (response.status === 403) throw new LinkExpiredError('The download link has expired');
  if (!response.ok || !response.body) throw new Error(`Download failed with ${response.status}`);
  try {
    const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
    const text = await new Response(stream).text();
    // The server checked it before saving. Checking again costs little and keeps one damaged file
    // from breaking the whole recording.
    return { batch: ingestBatchSchema.parse(JSON.parse(text)), bytes: text.length };
  } catch (error) {
    if (signal.aborted) throw error;
    return { batch: null, bytes: 0 };
  }
}

/** Downloads all parts of a recording and prepares them for the player. */
export async function loadRecording(
  getChunks: GetChunks,
  { signal, onProgress, maxBytes = MAX_UNZIPPED_BYTES }: LoadOptions,
): Promise<LoadedRecording> {
  const batches: NumberedBatch[] = [];
  let bytes = 0;
  let after: number | null = -1;
  let expiredAt: number | null = null;

  while (after !== null) {
    const page = chunkListSchema.parse(await getChunks(after >= 0 ? { after } : {}, signal));
    after = page.nextAfter;

    for (let index = 0; index < page.chunks.length; index += DOWNLOADS_AT_ONCE) {
      const group = page.chunks.slice(index, index + DOWNLOADS_AT_ONCE);
      let results;
      try {
        results = await Promise.all(group.map(({ url }) => downloadBatch(url, signal)));
      } catch (error) {
        const first = group[0]!.seq;
        // Fresh links fix an expired one. If the same part fails again, the problem is another one.
        if (!(error instanceof LinkExpiredError) || expiredAt === first) throw error;
        expiredAt = first;
        after = first - 1;
        break;
      }
      results.forEach(({ batch, bytes: size }, position) => {
        bytes += size;
        // A damaged part is treated like a missing one.
        if (batch) batches.push({ seq: group[position]!.seq, batch });
      });
      onProgress(batches.length);
      if (bytes > maxBytes) return { ...buildRecording(batches), isCutOff: true };
    }
  }
  return { ...buildRecording(batches), isCutOff: false };
}

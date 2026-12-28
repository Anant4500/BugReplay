import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';
import { ingestBatchSchema, MAX_BATCH_BYTES, type IngestBatch } from '@bugreplay/shared';
import { AppError } from '../../lib/app-error.ts';
import { isSimpleEnough } from './check-json-shape.ts';

const gunzipAsync = promisify(gunzip);

const invalid = (message: string) => new AppError('invalid_batch', message);

export async function unzip(body: Buffer): Promise<Buffer> {
  try {
    // A few kilobytes can unzip into gigabytes. Node stops as soon as the limit is passed.
    return await gunzipAsync(body, { maxOutputLength: MAX_BATCH_BYTES });
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ERR_BUFFER_TOO_LARGE') {
      throw new AppError('too_large', 'The batch is too large after decompression');
    }
    throw invalid('The body is not valid gzip');
  }
}

/** Turns JSON from a stranger into a checked batch. */
export function parseBatch(json: Buffer): IngestBatch {
  if (!isSimpleEnough(json)) throw invalid('The body has too many or too deep parts');
  let value: unknown;
  try {
    value = JSON.parse(json.toString('utf8'));
  } catch {
    // The original error quotes the body, so it is not passed on.
    throw invalid('The body is not valid JSON');
  }
  const result = ingestBatchSchema.safeParse(value);
  if (!result.success) {
    // Names the first wrong field, never its value.
    throw invalid(`Wrong format at "${result.error.issues[0]?.path.join('.') ?? ''}"`);
  }
  return result.data;
}

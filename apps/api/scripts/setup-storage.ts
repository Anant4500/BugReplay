import { RECORDING_DAYS } from '@bugreplay/shared';
import { createStorage } from '@bugreplay/storage';
import { loadApiEnv } from '../src/env.ts';

const env = loadApiEnv();
if (!env.S3_ENDPOINT) {
  throw new Error(
    'S3_ENDPOINT is not set. This script is for local storage, not real AWS buckets.',
  );
}
const storage = createStorage(env);
// Two days later than our own cleanup, so the two never compete.
await storage.prepareBucket(env.WEB_ORIGIN, RECORDING_DAYS + 2);
storage.close();
console.log(`Storage bucket "${env.S3_BUCKET}" is ready`);

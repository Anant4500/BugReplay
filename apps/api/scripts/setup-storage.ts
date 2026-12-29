import { createStorage } from '@bugreplay/storage';
import { loadApiEnv } from '../src/env.ts';

const env = loadApiEnv();
if (!env.S3_ENDPOINT) {
  throw new Error(
    'S3_ENDPOINT is not set. This script is for local storage, not real AWS buckets.',
  );
}
const storage = createStorage(env);
await storage.prepareBucket(env.WEB_ORIGIN);
storage.close();
console.log(`Storage bucket "${env.S3_BUCKET}" is ready`);

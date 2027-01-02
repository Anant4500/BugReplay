import { existsSync } from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const envFile = path.join(root, '.env');
process.loadEnvFile(existsSync(envFile) ? envFile : path.join(root, '.env.example'));

export const adminDatabaseUrl = process.env.DATABASE_URL!;
const testDatabaseUrl = new URL(adminDatabaseUrl);
testDatabaseUrl.pathname = '/bugreplay_test';

/** Integration tests use the local services, but their own database and bucket. */
export const integrationEnv = {
  DATABASE_URL: testDatabaseUrl.href,
  S3_BUCKET: 'bugreplay-test',
  REDIS_URL: process.env.REDIS_URL!,
  S3_ENDPOINT: process.env.S3_ENDPOINT!,
  S3_REGION: process.env.S3_REGION!,
  S3_ACCESS_KEY_ID: process.env.S3_ACCESS_KEY_ID!,
  S3_SECRET_ACCESS_KEY: process.env.S3_SECRET_ACCESS_KEY!,
  WEB_ORIGIN: process.env.WEB_ORIGIN!,
  SMTP_URL: process.env.SMTP_URL!,
  MAIL_FROM: process.env.MAIL_FROM!,
  /** Mailpit, where the tests read the emails that arrived. */
  MAIL_API_URL: process.env.MAIL_API_URL ?? 'http://localhost:8025/api/v1',
  JWT_ACCESS_SECRET: 'a-test-secret-with-at-least-32-characters',
};

import { parseEnv } from '@bugreplay/shared';
import { storageEnvSchema } from '@bugreplay/storage';
import { z } from 'zod';

const workerEnvSchema = storageEnvSchema.safeExtend({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
  /** Without it, no emails are sent. Everything else works. */
  SMTP_URL: z.url({ protocol: /^smtps?$/ }).optional(),
  MAIL_FROM: z.string().includes('@').default('BugReplay <alerts@localhost>'),
  /** Written when the worker is ready. */
  READY_FILE: z.string().optional(),
  /** The dashboard's address, for the links in emails. */
  WEB_ORIGIN: z.url({ protocol: /^https?$/ }),
});

export function loadWorkerEnv(source: Record<string, string | undefined> = process.env) {
  return parseEnv(workerEnvSchema, source);
}

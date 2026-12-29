import { parseEnv } from '@bugreplay/shared';
import { storageEnvSchema } from '@bugreplay/storage';
import { z } from 'zod';

const workerEnvSchema = storageEnvSchema.safeExtend({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
  SMTP_URL: z.url({ protocol: /^smtps?$/ }),
  MAIL_FROM: z.string().includes('@'),
  /** The dashboard's address, for the links in emails. */
  WEB_ORIGIN: z.url({ protocol: /^https?$/ }),
});

export function loadWorkerEnv(source: Record<string, string | undefined> = process.env) {
  return parseEnv(workerEnvSchema, source);
}

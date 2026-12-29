import { emailSchema, parseEnv } from '@bugreplay/shared';
import { storageEnvSchema } from '@bugreplay/storage';
import { z } from 'zod';

const apiEnvSchema = storageEnvSchema.safeExtend({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
  JWT_ACCESS_SECRET: z.string().min(32, 'must be at least 32 characters'),
  /** How many proxies stand before the API. Without it, all visitors would share one limit. */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  /** Only these people can create an account, separated by commas. Without it, everyone can. */
  REGISTRATION_EMAILS: z
    .string()
    .transform((text) => text.split(',').map((email) => email.trim()))
    .pipe(z.array(emailSchema))
    .optional(),
  /** The project of the demo shop, if there is one. */
  DEMO_PROJECT_KEY: z
    .string()
    .regex(/^pk_[\w-]+$/, 'must look like pk_…')
    .optional(),
  API_HOST: z.string().min(1).default('localhost'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  WEB_ORIGIN: z.url({ protocol: /^https?$/ }).refine((url) => URL.parse(url)?.origin === url, {
    error: 'must be an origin only, with no path or trailing slash',
  }),
});

export type ApiEnv = z.infer<typeof apiEnvSchema>;

export function loadApiEnv(source: Record<string, string | undefined> = process.env): ApiEnv {
  return parseEnv(apiEnvSchema, source);
}

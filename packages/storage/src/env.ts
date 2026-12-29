import { z } from 'zod';

export const storageEnvSchema = z
  .object({
    S3_ENDPOINT: z.url({ protocol: /^https?$/ }).optional(),
    /** Where browsers reach the storage, if that differs from the address inside the server. */
    S3_PUBLIC_ENDPOINT: z.url({ protocol: /^https?$/ }).optional(),
    S3_REGION: z.string().min(1),
    S3_BUCKET: z.string().min(3),
    S3_ACCESS_KEY_ID: z.string().min(1).optional(),
    S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  })
  .refine((env) => Boolean(env.S3_ACCESS_KEY_ID) === Boolean(env.S3_SECRET_ACCESS_KEY), {
    path: ['S3_SECRET_ACCESS_KEY'],
    error: 'set both S3 keys, or neither',
  });

export type StorageEnv = z.infer<typeof storageEnvSchema>;

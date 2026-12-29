import { z } from 'zod';
import { emailSchema } from './auth.ts';

export const MAX_OWNED_PROJECTS = 20;
export const MAX_ORIGINS = 20;

const isLocal = (hostname: string) =>
  ['localhost', '127.0.0.1', '[::1]'].includes(hostname) || hostname.endsWith('.localhost');

/**
 * Turns "https://Shop.test/" into "https://shop.test", exactly as browsers write it in the Origin
 * header, so ingest can compare the two as plain text.
 */
export const originSchema = z
  .string()
  .trim()
  .max(300, 'This address is too long')
  .transform((value, context) => {
    const fail = (message: string) => {
      context.addIssue({ code: 'custom', message });
      return z.NEVER;
    };
    const url = URL.parse(value);
    if (!url || !['http:', 'https:'].includes(url.protocol)) {
      return fail('Enter a full address, such as https://shop.example.com');
    }
    if (url.hostname.includes('*')) return fail('Wildcards are not allowed. Add each address');
    if (url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
      return fail('Enter only the address, without a path or anything after it');
    }
    if (url.protocol === 'http:' && !isLocal(url.hostname)) {
      return fail('Use https. Only localhost may use http');
    }
    return url.origin;
  });

const projectNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter a name')
  .max(80, 'Use at most 80 characters')
  // PostgreSQL cannot store a zero byte, and the request would fail with a server error.
  .refine((name) => !name.includes('\0'), { error: 'This name contains an invalid character' });

export const createProjectSchema = z.strictObject({ name: projectNameSchema });

export const updateProjectSchema = z
  .strictObject({
    name: projectNameSchema.optional(),
    allowedOrigins: z
      .array(originSchema)
      .max(MAX_ORIGINS, `Use at most ${MAX_ORIGINS} addresses`)
      .transform((origins) => [...new Set(origins)])
      .optional(),
  })
  .refine((changes) => Object.values(changes).some((value) => value !== undefined), {
    error: 'Nothing to change',
  });

export const addMemberSchema = z.strictObject({ email: emailSchema });

/** Whether I get an email about new errors in a project. */
export const alertSettingsSchema = z.strictObject({ emailAlerts: z.boolean() });

export const roleSchema = z.enum(['owner', 'member']);

export const projectSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  /** The role of the user who asked. */
  role: roleSchema,
});

export const projectSchema = projectSummarySchema.extend({
  publicKey: z.string(),
  allowedOrigins: z.array(z.string()),
  /** The setting of the user who asked. */
  emailAlerts: z.boolean(),
  members: z.array(z.object({ userId: z.uuid(), email: z.string(), role: roleSchema })),
});

export const projectListSchema = z.object({ projects: z.array(projectSummarySchema) });

export type Role = z.infer<typeof roleSchema>;
export type ProjectSummary = z.infer<typeof projectSummarySchema>;
export type Project = z.infer<typeof projectSchema>;
export type ProjectChanges = z.output<typeof updateProjectSchema>;

import { z } from 'zod';

export const PASSWORD_MIN_LENGTH = 10;
/** bcrypt ignores everything after 72 bytes, so a longer password would be cut silently. */
export const PASSWORD_MAX_BYTES = 72;

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'This email is too long')
  .pipe(z.email('Enter a valid email address'));

const passwordSchema = z
  .string()
  .refine((value) => new TextEncoder().encode(value).length <= PASSWORD_MAX_BYTES, {
    error: `Use at most ${PASSWORD_MAX_BYTES} characters. Accents and emoji count as more than one`,
  });

const newPasswordSchema = passwordSchema.min(
  PASSWORD_MIN_LENGTH,
  `Use at least ${PASSWORD_MIN_LENGTH} characters`,
);

export const registerSchema = z.object({ email: emailSchema, password: newPasswordSchema });

/** Login does not repeat the minimum length: the rule may change after someone registers. */
export const loginSchema = z.object({
  email: emailSchema,
  password: passwordSchema.min(1, 'Enter your password'),
});

export const changePasswordSchema = z.strictObject({
  currentPassword: passwordSchema.min(1, 'Enter your current password'),
  newPassword: newPasswordSchema,
});

export const forgotPasswordSchema = z.strictObject({ email: emailSchema });

/** The token is the secret of a one-time link. */
export const resetPasswordSchema = z.strictObject({
  token: z.string().max(100),
  password: newPasswordSchema,
});

export const PASSWORD_QUEUE = 'passwords';

/** Work for the worker: send a link to this address, if it belongs to an account. */
export const passwordEmailJobSchema = z.object({ email: emailSchema });

export const userSchema = z.object({ id: z.uuid(), email: z.string() });

export const authResponseSchema = z.object({ accessToken: z.string(), user: userSchema });

export const errorResponseSchema = z.object({
  error: z.string(),
  code: z.string().optional(),
  /** Messages for single form fields, by field name. */
  fields: z.record(z.string(), z.string()).optional(),
});

export type Credentials = z.output<typeof registerSchema>;
export type PasswordChange = z.output<typeof changePasswordSchema>;
export type PasswordReset = z.output<typeof resetPasswordSchema>;
export type PasswordEmailJob = z.infer<typeof passwordEmailJobSchema>;
export type User = z.infer<typeof userSchema>;
export type AuthResponse = z.infer<typeof authResponseSchema>;
export type ErrorResponse = z.infer<typeof errorResponseSchema>;

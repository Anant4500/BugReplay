import { z } from 'zod';

/**
 * Validates environment variables at startup, so a bad setup fails at once
 * instead of on the first request. Errors name the variables, never their values.
 */
export function parseEnv<T extends z.ZodType>(
  schema: T,
  source: Record<string, string | undefined>,
): z.output<T> {
  const result = schema.safeParse(source);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => {
    const name = issue.path.join('.') || 'environment';
    return `  - ${name}: ${name in source && source[name] !== undefined ? issue.message : 'missing'}`;
  });
  throw new Error(`Invalid environment variables:\n${problems.join('\n')}`);
}

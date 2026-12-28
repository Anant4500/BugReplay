import type { z } from 'zod';
import { AppError } from './app-error.ts';

/** Validates a request body or its query parameters, and reports the first problem of each field. */
export function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;

  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const field = issue.path.join('.');
    if (field) fields[field] ??= issue.message;
  }
  throw new AppError('invalid_input', 'Some of the information is missing or invalid', fields);
}

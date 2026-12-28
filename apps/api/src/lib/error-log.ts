/**
 * The text to log for an unexpected error. Prisma repeats the whole query in its messages, with
 * values such as password hashes and emails, so only the error's type, code and location are kept.
 * Extra properties are never logged, because they can hold request data.
 */
export function toLogText(error: unknown): string {
  if (!(error instanceof Error)) return 'Unknown error';
  const stack = error.stack ?? error.name;
  if (!error.name.startsWith('Prisma')) return stack;

  const code = 'code' in error && typeof error.code === 'string' ? ` ${error.code}` : '';
  const location = stack.split('\n').filter((line) => /^\s+at /.test(line));
  return [`${error.name}${code} (message hidden: it can contain user data)`, ...location].join(
    '\n',
  );
}

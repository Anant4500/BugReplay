/**
 * A short reason for the log. When "localhost" fails on both IPv4 and IPv6, Node throws an
 * error with an empty message, and only the code (such as ECONNREFUSED) says what happened.
 */
export function describeError(error: Error & { code?: unknown }): string {
  if (error.message) return error.message;
  return typeof error.code === 'string' ? error.code : error.name;
}

// Kept apart from the Zod schemas, so the SDK can use these without adding Zod to every website.

/** The largest batch after decompression. The server refuses anything bigger. */
export const MAX_BATCH_BYTES = 5 * 1024 * 1024;

/** The largest batch as it travels, normally compressed. */
export const MAX_BODY_BYTES = 2 * 1024 * 1024;

/** A normal hour has about 720. The SDK starts a new session before it reaches this. */
export const MAX_CHUNKS_PER_SESSION = 5000;

export const MAX_EVENTS_PER_BATCH = 20_000;
export const MAX_ERRORS_PER_BATCH = 20;
export const MAX_REQUESTS_PER_BATCH = 200;

export const MAX_TEXT_LENGTH = 1000;
export const MAX_STACK_LENGTH = 5000;
export const MAX_URL_LENGTH = 1000;

/**
 * The key and the compression flag travel in the address. A custom header would make the browser ask
 * for permission first (a preflight request), which is unreliable while a page is closing.
 */
export const KEY_PARAM = 'key';
export const GZIP_PARAM = 'gzip';

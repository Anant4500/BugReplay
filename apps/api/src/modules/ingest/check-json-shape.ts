/** A real page of the maximum size has about 200,000 objects and lists. */
export const MAX_JSON_PARTS = 300_000;
/** Browsers stop nesting HTML at 512 elements, and each level uses two levels of JSON. */
export const MAX_JSON_DEPTH = 2000;

const QUOTE = 0x22;
const BACKSLASH = 0x5c;
const OPEN_LIST = 0x5b;
const CLOSE_LIST = 0x5d;
const OPEN_OBJECT = 0x7b;
const CLOSE_OBJECT = 0x7d;

/**
 * Says whether JSON is simple enough to parse quickly, by counting brackets outside of text.
 * JSON.parse blocks the whole server, and a few kilobytes of gzip can hold millions of brackets that
 * keep it busy for half a second. This scan takes a few milliseconds and needs no memory.
 */
export function isSimpleEnough(json: Buffer): boolean {
  let parts = 0;
  let depth = 0;
  let inText = false;
  for (let index = 0; index < json.length; index += 1) {
    const byte = json[index];
    if (inText) {
      // A backslash hides the next character, which may be a quote.
      if (byte === BACKSLASH) index += 1;
      else if (byte === QUOTE) inText = false;
    } else if (byte === QUOTE) {
      inText = true;
    } else if (byte === OPEN_LIST || byte === OPEN_OBJECT) {
      parts += 1;
      depth += 1;
      if (parts > MAX_JSON_PARTS || depth > MAX_JSON_DEPTH) return false;
    } else if (byte === CLOSE_LIST || byte === CLOSE_OBJECT) {
      depth -= 1;
    }
  }
  return true;
}

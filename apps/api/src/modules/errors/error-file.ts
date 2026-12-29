/** The file at the end of an address, before its line number. */
const FILE = /([^/\\\s()@?#]+\.[cm]?[jt]sx?)(?:\?[^\s:)]*)?:\d+/;
/** The random part that build tools add, as in "checkout-BM8uo5OE.js". */
const BUILD_HASH = /[-.](?=\w*[\dA-Z])\w{8,}(?=\.\w+$)/;

/** The file where an error happened, such as "checkout.js", or null if the stack does not say. */
export function errorFile(stack: string): string | null {
  // The first lines are enough, and a made-up stack can be very long.
  const file = FILE.exec(stack.slice(0, 2000))?.[1];
  return file ? file.replace(BUILD_HASH, '').slice(0, 100) : null;
}

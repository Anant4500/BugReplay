// These functions run in the visitor's browser, before anything is stored or sent.

/** Hides what a visitor typed. The result never shows how long the text was. */
export function maskInput(value: string): string {
  if (value === '') return '';
  return '****';
}

/** A path part is private if it looks like an email, a token or a long id. */
function isPrivate(part: string): boolean {
  if (part.includes('@') || part.includes('%40')) return true;

  const hasLetter = /[a-z]/i.test(part);
  const hasDigit = /\d/.test(part);
  return part.length >= 20 && hasLetter && hasDigit;
}

/** Keeps only the safe parts of an address: the website and a cleaned path. */
export function cleanUrl(url: string, base: string): string {
  const parsed = URL.parse(url, base);
  if (!parsed) return '';

  const isWebsite = parsed.protocol === 'http:' || parsed.protocol === 'https:';
  if (!isWebsite) return parsed.protocol;

  const parts = parsed.pathname.split('/');
  const cleanParts = parts.map((part) => (isPrivate(part) ? ':hidden' : part));
  return parsed.origin + cleanParts.join('/');
}

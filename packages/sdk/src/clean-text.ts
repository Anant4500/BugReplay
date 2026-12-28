import { MAX_STACK_LENGTH, MAX_TEXT_LENGTH } from '@bugreplay/shared/ingest-limits';
import { cleanUrl } from './masking.ts';

const HIDDEN = ':hidden';

// Every repeat below has a limit. Without limits, one long unusual message can make a pattern scan
// the same text again and again, and freeze the website for seconds.
const WEB_ADDRESS = /\bhttps?:\/\/[^\s"'<>()\\]+/gi;
const EMAIL = /[^\s"'<>()=:,;/\\@]{1,64}@[^\s"'<>()=:,;/\\@]{1,255}/g;
/** 13 to 19 digits, as on a payment card, with optional spaces or dashes. */
const CARD_NUMBER = /\b\d(?:[ -]?\d){12,18}\b/g;
/** "password": "x", password=x and similar, up to the end of the value. */
const SECRET_FIELD =
  /(?<![\w-])(["']?[\w-]{0,40}?(?:passw|pwd|secret|token|auth|cookie|session|api[_-]?key|card|cvv|cvc|ssn)[\w-]{0,40}["']?\s{0,5}[:=]\s{0,5})("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|(?:bearer\s{1,5})?[^\s,;&})\]]+)/gi;
const LONG_WORD = /[\w.+/=-]{20,}/g;

const looksLikeToken = (word: string) => /[a-z]/i.test(word) && /\d/.test(word);

/**
 * Removes private-looking values from console and error messages. This works by recognising patterns,
 * so unlike the masking of inputs it is a best effort and not a guarantee.
 */
export function cleanText(text: string, base: string): string {
  return (
    text
      // Cut first, with room to spare, so a huge message cannot make the page slow.
      .slice(0, MAX_TEXT_LENGTH * 4)
      .replace(SECRET_FIELD, `$1${HIDDEN}`)
      .replace(WEB_ADDRESS, (url) => cleanUrl(url, base))
      .replace(EMAIL, HIDDEN)
      .replace(CARD_NUMBER, HIDDEN)
      .replace(LONG_WORD, (word) => (looksLikeToken(word) ? HIDDEN : word))
      .slice(0, MAX_TEXT_LENGTH)
  );
}

/**
 * Cleans a stack trace: the message lines like any text, and the code locations only by removing the
 * query. File names such as "checkout-BM8uo5OE4kd92.js" look like tokens but are needed.
 */
export function cleanStack(stack: string, base: string): string {
  return stack
    .slice(0, MAX_STACK_LENGTH * 2)
    .split('\n')
    .map((line) => {
      const isLocation = /^\s*at |@.*:\d+:\d+$|^https?:.*:\d+:\d+$/.test(line);
      if (!isLocation) return cleanText(line, base);
      return line.replace(WEB_ADDRESS, (address) => {
        const position = /(?::\d+){1,2}$/.exec(address)?.[0] ?? '';
        const url = URL.parse(address.slice(0, address.length - position.length));
        return url ? `${url.origin}${url.pathname}${position}` : HIDDEN;
      });
    })
    .join('\n')
    .slice(0, MAX_STACK_LENGTH);
}

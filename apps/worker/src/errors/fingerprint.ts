import { createHash } from 'node:crypto';
import type { ErrorRecord } from '@bugreplay/shared';

// This file decides which errors are the same bug. fingerprint.test.ts checks it.

/** Replaces every word that contains a digit, such as "1234" or "abc123", with "#". */
function cleanMessage(message: string): string {
  return message.replace(/[\w.-]+/g, (word) => (/\d/.test(word) ? '#' : word));
}

/** Finds where the error happened: the function and the file, without the line number. */
function findPlace(stack: string): string {
  const isPlace = (line: string) => /^\s*at |@https?:/.test(line);
  const firstPlace = stack.split('\n').find(isPlace) ?? '';

  return firstPlace
    .trim()
    .replace(/:\d+/g, '') // the line and column, such as ":10:25"
    .replace(/[-.]\w{8,}(?=\.\w+\)?$)/, ''); // the random part of "checkout-BM8uo5OE.js"
}

/** The same bug always gives the same code, and another bug gives another code. */
export function fingerprint(error: Pick<ErrorRecord, 'type' | 'message' | 'stack'>): string {
  const parts = [error.type, cleanMessage(error.message), findPlace(error.stack)];
  return createHash('sha256').update(parts.join('\n')).digest('hex');
}

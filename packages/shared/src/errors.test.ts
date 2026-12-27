import { expect, test } from 'vitest';
import { describeError } from './errors.ts';

test('uses the message, then the code, then the name', () => {
  expect(describeError(new Error('Connection is closed.'))).toBe('Connection is closed.');
  const empty = new AggregateError([], '');
  expect(describeError(Object.assign(empty, { code: 'ECONNREFUSED' }))).toBe('ECONNREFUSED');
  expect(describeError(new TypeError(''))).toBe('TypeError');
});

import { expect, test } from 'vitest';
import { fingerprint } from './fingerprint.ts';

const place = (file: string, position: string, name = 'pay') =>
  `    at ${name} (https://shop.test/assets/${file}:${position})`;
const error = {
  type: 'TypeError',
  message: 'Cannot load order 1234',
  stack: `TypeError: Cannot load order 1234\n${place('checkout.js', '10:25')}\n${place('main.js', '1:1', 'start')}`,
};
const code = fingerprint;
const same = (changes: Partial<typeof error>) => code({ ...error, ...changes }) === code(error);

test('the same error always gets the same short code', () => {
  expect(code(error)).toBe(code({ ...error }));
  expect(code(error)).toMatch(/^[0-9a-f]{64}$/);
});

test.each([
  'Cannot load order 9876',
  'Cannot load order 3f2504e0-4f89-41d3-9a0c-0305e82c3301',
  'Cannot load order abc123def',
  'Cannot load order 12.50',
])('numbers and ids in the message do not matter: %s', (message) => {
  expect(same({ message })).toBe(true);
});

test('a new version of the website does not make an old bug look new', () => {
  // The code moved to another line.
  expect(same({ stack: `x\n${place('checkout.js', '99:3')}` })).toBe(true);
  // Build tools put a new random part into the file name each time.
  const first = code({ ...error, stack: place('checkout-BM8uo5OE.js', '1:200') });
  const second = code({ ...error, stack: place('checkout-DJcaHMuB.js', '1:317') });
  expect(second).toBe(first);
});

test('only the first place counts, not how the visitor got there', () => {
  expect(same({ stack: `${place('checkout.js', '10:25')}\n${place('menu.js', '5:5')}` })).toBe(
    true,
  );
});

test.each([
  ['another type', { type: 'RangeError' }],
  ['another message', { message: 'Cannot save order 1234' }],
  ['another file', { stack: place('cart.js', '10:25') }],
  ['another function', { stack: place('checkout.js', '10:25', 'refund') }],
  ['another property', { message: "Cannot read properties of undefined (reading 'total')" }],
])('%s is another bug', (_name, changes) => {
  expect(same(changes)).toBe(false);
});

test('works with the stacks of Firefox and Safari', () => {
  const firefox = (line: number) => ({ ...error, stack: `pay@https://shop.test/app.js:${line}:3` });
  expect(code(firefox(7))).toBe(code(firefox(8)));
  const other = { ...error, stack: 'refund@https://shop.test/app.js:7:3' };
  expect(code(firefox(7))).not.toBe(code(other));
});

test('an address inside the message is not taken for the place', () => {
  const failed = (page: string) => ({
    ...error,
    stack: `Error: failed https://shop.test/${page}\n${place('checkout.js', '1:1')}`,
  });
  expect(code(failed('a'))).toBe(code(failed('b')));
});

test('works without a stack, and with very long texts', () => {
  expect(code({ ...error, stack: '' })).toBe(code({ ...error, stack: 'nothing useful' }));
  const started = performance.now();
  for (const piece of ['a', '1', '-', '.', 'a1 ', ' at ', '@http', ':1']) {
    code({ type: piece, message: piece.repeat(1000), stack: piece.repeat(5000) });
  }
  expect(performance.now() - started).toBeLessThan(500);
});

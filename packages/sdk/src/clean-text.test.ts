import { expect, test } from 'vitest';
import { cleanStack, cleanText } from './clean-text.ts';

const base = 'https://shop.test/cart';
const clean = (text: string) => cleanText(text, base);

test.each([
  'Payment failed: card declined',
  "Cannot read properties of undefined (reading 'total')",
  'Order 12345 has 3 items',
])('a normal message stays readable: %s', (text) => {
  expect(clean(text)).toBe(text);
});

test.each([
  ['No user ana@example.com', 'ana@example.com'],
  ['Card 4242 4242 4242 4242 refused', '4242'],
  ['Card 4242424242424242 refused', '4242'],
  ['{"user":"ana","password":"hunter2"}', 'hunter2'],
  ['{"password":"with \\"quotes\\" inside"}', 'inside'],
  ['{"accessToken":"abc123"}', 'abc123'],
  ["{ api_key: 'k-1' }", 'k-1'],
  ['password=hunter2&next=1', 'hunter2'],
  ['Authorization: Bearer abc.def', 'abc.def'],
  ['Got eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0', 'eyJ'],
  ['GET https://shop.test/reset?token=abc failed', 'abc'],
])('%s loses its private part', (text, secret) => {
  expect(clean(text)).not.toContain(secret);
});

test('very long text is cut and does not take long', () => {
  const started = performance.now();
  for (const piece of [
    'a1',
    '4 ',
    '"token":',
    'a@',
    'https://',
    'card',
    'token-',
    'x="',
    '\\',
    ' ',
    'a.',
    '@',
  ]) {
    expect(clean(piece.repeat(200_000)).length).toBeLessThanOrEqual(1000);
  }
  expect(performance.now() - started).toBeLessThan(500);
});

test('a stack keeps its files and positions but loses private parts', () => {
  const stack = [
    'TypeError: bad user ana@example.com',
    '    at pay (https://shop.test/assets/checkout-BM8uo5OE4kd92aa.js?v=secret1:10:25)',
    'pay@https://shop.test/app.js?session=secret2:7:3',
  ].join('\n');
  expect(cleanStack(stack, base)).toBe(
    [
      'TypeError: bad user :hidden',
      '    at pay (https://shop.test/assets/checkout-BM8uo5OE4kd92aa.js:10:25)',
      'pay@https://shop.test/app.js:7:3',
    ].join('\n'),
  );
});

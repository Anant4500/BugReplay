import { expect, test } from 'vitest';
import { errorFile } from './error-file.ts';

test.each([
  ['TypeError: x\n    at pay (https://shop.test/js/checkout.js:48:21)', 'checkout.js'],
  ['pay@https://shop.test/checkout-BM8uo5OE.js:1:2', 'checkout.js'],
  ['    at https://shop.test/src/cart.tsx?v=1a2b3c:10:5', 'cart.tsx'],
  ['    at https://shop.test/product-gallery.js:1:1', 'product-gallery.js'],
  ['    at new Promise (<anonymous>)\n    at load (app.mjs:3:1)', 'app.mjs'],
  ['', null],
  ['no place at all', null],
])('%j happened in %j', (stack, expected) => {
  expect(errorFile(stack)).toBe(expected);
});

test('difficult texts are quick', () => {
  const started = performance.now();
  for (const piece of ['a', '.js', 'a.js:', '-a', '/a.', 'A1']) errorFile(piece.repeat(20_000));
  expect(performance.now() - started).toBeLessThan(200);
});

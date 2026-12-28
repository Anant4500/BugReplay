import { expect, test } from 'vitest';
import { MAX_ORIGINS, originSchema, updateProjectSchema } from './projects.ts';

test.each([
  ['https://shop.test', 'https://shop.test'],
  [' https://Shop.TEST/ ', 'https://shop.test'],
  ['https://shop.test:443', 'https://shop.test'],
  ['https://shop.test:8443', 'https://shop.test:8443'],
  ['https://bücher.test', 'https://xn--bcher-kva.test'],
  ['http://localhost:3000', 'http://localhost:3000'],
  ['http://127.0.0.1:8080', 'http://127.0.0.1:8080'],
])('%s is saved as %s, the way browsers send it', (input, expected) => {
  expect(originSchema.parse(input)).toBe(expected);
});

test.each([
  'shop.test',
  '*',
  'null',
  'https://*.shop.test',
  'https://shop.test/cart',
  'https://shop.test?x=1',
  'https://shop.test/#top',
  'https://user:pass@shop.test',
  'http://shop.test',
  'http://localhost.evil.test',
  'javascript:alert(1)',
  'file:///etc/passwd',
  '',
])('refuses "%s"', (input) => {
  expect(originSchema.safeParse(input).success).toBe(false);
});

test('repeated addresses are saved once', () => {
  const allowedOrigins = ['https://a.test', 'https://A.test/', 'https://b.test'];
  expect(updateProjectSchema.parse({ allowedOrigins })).toEqual({
    allowedOrigins: ['https://a.test', 'https://b.test'],
  });
});

test('a change needs known fields, at least one of them, and not too many addresses', () => {
  const many = Array.from({ length: MAX_ORIGINS + 1 }, (_, i) => `https://s${i}.test`);
  for (const body of [
    {},
    { publicKey: 'pk_mine' },
    { name: '  ' },
    { name: 'a\0b' },
    { allowedOrigins: many },
  ]) {
    expect(updateProjectSchema.safeParse(body).success).toBe(false);
  }
});

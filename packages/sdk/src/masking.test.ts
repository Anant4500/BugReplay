import { describe, expect, test } from 'vitest';
import { cleanUrl, maskInput } from './masking.ts';

describe('maskInput', () => {
  test('rule 1: an empty value stays empty', () => {
    expect(maskInput('')).toBe('');
  });

  test('rule 2: the typed text is gone', () => {
    for (const value of ['hunter2', '4242 4242 4242 4242', 'ana@example.com', '🔒🔒', ' ', '0']) {
      const masked = maskInput(value);
      expect(masked).not.toBe('');
      expect(masked).not.toContain(value);
    }
  });

  test('rule 2: every value looks the same, so the length is hidden', () => {
    const results = ['a', 'hunter2', 'a very long password with many words', '*'].map(maskInput);
    expect(new Set(results).size).toBe(1);
  });
});

describe('cleanUrl', () => {
  const base = 'https://shop.test/account/settings?user=7';
  const clean = (url: string) => cleanUrl(url, base);

  test('an address with nothing private stays the same', () => {
    expect(clean('https://shop.test/products/shoes')).toBe('https://shop.test/products/shoes');
    expect(clean('http://localhost:3000/cart')).toBe('http://localhost:3000/cart');
  });

  test('rule 1: the query and the hash are removed', () => {
    expect(clean('https://shop.test/cart?token=abc')).toBe('https://shop.test/cart');
    expect(clean('https://shop.test/cart#access_token=abc')).toBe('https://shop.test/cart');
    expect(clean('https://shop.test/a?b=1#c?d')).toBe('https://shop.test/a');
  });

  test('rule 2: a username and password are removed', () => {
    expect(clean('https://ana:secret@shop.test/cart')).toBe('https://shop.test/cart');
  });

  test('rule 3: a relative address becomes a full one, without the private parts of the base', () => {
    expect(clean('/api/pay?card=1')).toBe('https://shop.test/api/pay');
    expect(clean('profile')).toBe('https://shop.test/account/profile');
    expect(clean('//cdn.test/a.js')).toBe('https://cdn.test/a.js');
    expect(clean('')).toBe('https://shop.test/account/settings');
  });

  test.each([
    ['mailto:ana@example.com', 'mailto:'],
    ['tel:+15551234567', 'tel:'],
    ['data:text/plain,secret', 'data:'],
    ['blob:https://shop.test/0b1c', 'blob:'],
    ['javascript:alert(document.cookie)', 'javascript:'],
  ])('rule 4: %s becomes %s', (url, expected) => {
    expect(clean(url)).toBe(expected);
  });

  test('rule 5: an address that cannot be read becomes empty and never throws', () => {
    expect(clean('https://')).toBe('');
    expect(clean('http://[bad')).toBe('');
    expect(cleanUrl('/cart', 'not a base')).toBe('');
  });

  test.each([
    ['/reset/eyJhbGciOiJIUzI1NiJ9abc', '/reset/:hidden'],
    ['/orders/3f2504e0-4f89-41d3-9a0c-0305e82c3301/items', '/orders/:hidden/items'],
    ['/users/ana@example.com/edit', '/users/:hidden/edit'],
    ['/users/ana%40example.com', '/users/:hidden'],
  ])('rule 6: %s becomes %s', (path, expected) => {
    expect(clean(`https://shop.test${path}`)).toBe(`https://shop.test${expected}`);
  });

  test('rule 6: normal path parts are kept', () => {
    // Long words without digits, and short parts with digits, help to find a bug.
    for (const path of ['/orders/12345', '/internationalization-settings', '/v2/checkout', '/']) {
      expect(clean(`https://shop.test${path}`)).toBe(`https://shop.test${path}`);
    }
  });
});

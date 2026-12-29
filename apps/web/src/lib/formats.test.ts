import { expect, test } from 'vitest';
import { countBars } from '../components/Timeline.tsx';
import { formatAgo } from './format-date.ts';
import { pathOf, shortUrl } from './format-url.ts';

const now = Date.parse('2026-12-30T12:00:00Z');

test.each([
  [5, 'just now'],
  [-60, 'just now'],
  [125, '2 minutes ago'],
  [3 * 3600, '3 hours ago'],
  [30 * 3600, 'yesterday'],
  [5 * 86_400, '5 days ago'],
])('%i seconds before now is "%s"', (seconds, expected) => {
  expect(formatAgo(new Date(now - seconds * 1000).toISOString(), now)).toBe(expected);
});

test.each([
  ['https://shop.test/cart', 'shop.test/cart', '/cart'],
  ['http://localhost:5199/', 'localhost:5199', '/'],
  ['', 'Unknown page', 'Unknown page'],
  ['not an address', 'not an address', 'not an address'],
])('%j is shown as %j and %j', (url, short, path) => {
  expect([shortUrl(url), pathOf(url)]).toEqual([short, path]);
});

test('the strip has one bar per part of the time, and the last moment is on the last bar', () => {
  expect(countBars([0, 0, 0, 0, 500, 1000], 1000, 4)).toEqual([100, 0, 50, 50]);
  expect(countBars([], 1000, 3)).toEqual([0, 0, 0]);
  expect(countBars([0], 0, 2)).toEqual([100, 0]);
});

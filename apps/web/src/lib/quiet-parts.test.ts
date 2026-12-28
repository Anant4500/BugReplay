import { expect, test } from 'vitest';
import { findJump } from './quiet-parts.ts';

const actions = [100, 2000, 60_000, 60_500];
const DURATION = 90_000;

test.each([
  ['right after an action, its result is shown first', 2500, null],
  ['then the quiet part is skipped, up to just before the next action', 3000, 59_000],
  ['also when starting in the middle of it', 30_000, 59_000],
  ['the last second before the action is played', 59_200, null],
  ['short pauses are played', 1500, null],
  ['a quiet end is skipped too', 70_000, 89_000],
  ['the very end stops', DURATION, null],
])('%s', (_name, time, expected) => {
  expect(findJump(actions, time, DURATION)).toBe(expected);
});

test('a recording without any action jumps to its end', () => {
  expect(findJump([], 2000, 60_000)).toBe(59_000);
  expect(findJump([], 0, 3000)).toBeNull();
});

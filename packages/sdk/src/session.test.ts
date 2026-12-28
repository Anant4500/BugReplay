// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { IDLE_MS, MAX_SESSION_MS, openSession } from './session.ts';

const KEY = 'pk_test';

beforeEach(() => {
  sessionStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('after a reload the session and its batch numbers continue', () => {
  const first = openSession(KEY);
  expect([first.takeSeq(), first.takeSeq()]).toEqual([0, 1]);
  first.release();
  const second = openSession(KEY);
  expect(second.getId()).toBe(first.getId());
  expect(second.takeSeq()).toBe(2);
});

test('a duplicated tab, which copies the storage, gets its own session', () => {
  const original = openSession(KEY);
  original.takeSeq();
  const copy = openSession(KEY);
  expect(copy.getId()).not.toBe(original.getId());
  expect(copy.takeSeq()).toBe(0);
});

test('nothing is recorded while the visitor is away, and a new session starts when they return', () => {
  const session = openSession(KEY);
  const id = session.getId();
  vi.advanceTimersByTime(IDLE_MS - 1);
  expect(session.check(false)).toBe('record');
  vi.advanceTimersByTime(1);
  expect(session.check(false)).toBe('ignore');
  expect(session.check(true)).toBe('restart');
  session.restart();
  expect(session.getId()).not.toBe(id);
  expect(session.takeSeq()).toBe(0);
  expect(session.check(false)).toBe('record');
});

test('a session ends after its maximum length, even for a busy visitor', () => {
  const session = openSession(KEY);
  for (let passed = 0; passed < MAX_SESSION_MS; passed += 60_000) {
    expect(session.check(true)).toBe('record');
    vi.advanceTimersByTime(60_000);
  }
  expect(session.check(true)).toBe('restart');
});

test('a very busy session ends before the server refuses its batch numbers', () => {
  const session = openSession(KEY);
  let seq = 0;
  while (session.check(false) === 'record') seq = session.takeSeq();
  expect(seq).toBeGreaterThan(4900);
  expect(seq).toBeLessThan(4990);
});

test('a page opened long after the last one starts a new session', () => {
  const first = openSession(KEY);
  first.release();
  vi.advanceTimersByTime(IDLE_MS);
  expect(openSession(KEY).getId()).not.toBe(first.getId());
});

test('going back to an old page uses the numbers the newer page left behind', () => {
  const oldPage = openSession(KEY);
  oldPage.takeSeq();
  oldPage.release();
  const newPage = openSession(KEY);
  newPage.takeSeq();
  newPage.takeSeq();
  newPage.release();
  oldPage.reopen();
  expect(oldPage.takeSeq()).toBe(3);
});

test.each(['not json', '{}', '{"id":"x","seq":"1"}', '[]'])(
  'broken storage is ignored: %s',
  (raw) => {
    sessionStorage.setItem(`bugreplay:${KEY}`, raw);
    expect(openSession(KEY).takeSeq()).toBe(0);
  },
);

test('it works when storage is blocked', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  const session = openSession(KEY);
  expect([session.takeSeq(), session.takeSeq()]).toEqual([0, 1]);
});

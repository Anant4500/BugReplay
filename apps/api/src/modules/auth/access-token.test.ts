import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { afterEach, expect, test, vi } from 'vitest';
import { createAccessTokens } from './access-token.ts';

const secret = 'test-secret-that-is-at-least-32-characters';
const tokens = createAccessTokens(secret);
const userId = randomUUID();
const claims = { subject: userId, issuer: 'bugreplay', audience: 'bugreplay-dashboard' };

afterEach(() => {
  vi.useRealTimers();
});

test('a signed token gives back the user id', () => {
  expect(tokens.verify(tokens.sign(userId))).toBe(userId);
});

test('a token stops working after 15 minutes', () => {
  vi.useFakeTimers();
  const token = tokens.sign(userId);
  vi.advanceTimersByTime(14 * 60_000);
  expect(tokens.verify(token)).toBe(userId);
  vi.advanceTimersByTime(2 * 60_000);
  expect(tokens.verify(token)).toBeNull();
});

test.each([
  ['signed with another secret', () => createAccessTokens('x'.repeat(40)).sign(userId)],
  ['with no signature', () => jwt.sign({}, '', { ...claims, algorithm: 'none' })],
  ['using another algorithm', () => jwt.sign({}, secret, { ...claims, algorithm: 'HS512' })],
  ['made for another app', () => jwt.sign({}, secret, { ...claims, audience: 'other' })],
  ['without a user id', () => jwt.sign({}, secret, { ...claims, subject: 'admin' })],
  ['that is not a token', () => 'nonsense'],
])('rejects a token %s', (_name, makeToken) => {
  expect(tokens.verify(makeToken())).toBeNull();
});

test('rejects a token whose user id was changed', () => {
  const [header, , signature] = tokens.sign(userId).split('.');
  const payload = Buffer.from(
    JSON.stringify({ sub: randomUUID(), iss: 'bugreplay', aud: 'bugreplay-dashboard' }),
  ).toString('base64url');
  expect(tokens.verify(`${header}.${payload}.${signature}`)).toBeNull();
});

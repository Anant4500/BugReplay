import { expect, test } from 'vitest';
import { loginSchema, registerSchema } from './auth.ts';

const password = 'long enough password';

test('emails are trimmed and lowercased, so one address is one account', () => {
  expect(registerSchema.parse({ email: '  Ana@Example.TEST ', password }).email).toBe(
    'ana@example.test',
  );
});

test.each([
  ['a short password', 'nine char'],
  ['73 plain characters', 'a'.repeat(73)],
  ['19 emoji, which take 76 bytes', '🔒'.repeat(19)],
])('registration rejects %s', (_name, value) => {
  expect(registerSchema.safeParse({ email: 'a@example.test', password: value }).success).toBe(
    false,
  );
});

test('registration accepts exactly 72 bytes and keeps spaces', () => {
  const value = ` ${'a'.repeat(70)} `;
  expect(registerSchema.parse({ email: 'a@example.test', password: value }).password).toBe(value);
});

test('login accepts a short password, so the answer is "wrong password" and not a rule', () => {
  expect(loginSchema.safeParse({ email: 'a@example.test', password: 'x' }).success).toBe(true);
});

import { randomUUID } from 'node:crypto';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { calls, openPage, routes, setUpFakeApi } from '../test/open-app.tsx';

setUpFakeApi();

const sessionId = randomUUID();
const token = 'b'.repeat(43);
const demo = 'POST /api/demo/replay';

test('a visitor of the shop lands on their own replay, without a login', async () => {
  let sent: unknown;
  let secret: string | undefined;
  routes[demo] = ({ body }) => {
    sent = body;
    return { status: 201, body: { token, expiresAt: '2027-01-05T10:00:00.000Z' } };
  };
  routes['GET /api/shared'] = ({ authorization }) => {
    secret = authorization;
    return { status: 404, body: { error: 'This link no longer works' } };
  };
  await openPage(`/demo?at=5#${sessionId}`);
  await screen.findByRole('heading', { name: 'This link no longer works' }, { timeout: 4000 });
  expect(sent).toEqual({ sessionId });
  expect(secret).toBe(`Share ${token}`);
  // One link, and no login.
  expect(calls).toEqual([demo, 'GET /api/shared']);
});

test('a visit that is gone says so, and other problems can be tried again', async () => {
  routes[demo] = () => ({ status: 404, body: { error: 'Recording not found' } });
  await openPage(`/demo#${sessionId}`);
  await screen.findByRole('heading', { name: 'There is no replay of this visit' });
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
});

test('too many requests can be tried again later', async () => {
  const error = 'Too many attempts. Please wait and try again.';
  routes[demo] = () => ({ status: 429, body: { error } });
  await openPage(`/demo#${sessionId}`);
  await screen.findByText(error);
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await screen.findByText(error);
  expect(calls.filter((call) => call === demo)).toHaveLength(2);
});

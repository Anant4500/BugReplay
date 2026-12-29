import { randomUUID } from 'node:crypto';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import {
  calls,
  loggedIn,
  loggedOut,
  loginReply,
  openPage,
  routes,
  setUpFakeApi,
  user,
} from './test/open-app.tsx';

setUpFakeApi();

test('a new visitor sees the landing page at once, and other pages ask for a login', async () => {
  await openPage('/');
  // Without waiting for the API's answer.
  screen.getByRole('heading', { level: 1, name: 'Stop guessing how it broke. Watch it.' });
  expect(screen.getAllByRole('link', { name: 'Create account' })[0]!.getAttribute('href')).toBe(
    '/register',
  );
  await waitFor(() => expect(calls).toEqual(['POST /api/auth/refresh']));
});

test('a page that needs a login leads to the login page', async () => {
  await openPage(`/projects/${randomUUID()}`);
  await screen.findByRole('heading', { name: 'Log in' });
});

test('the theme is remembered, and "System" forgets it', async () => {
  loggedIn();
  await openPage('/');
  const theme = await screen.findByLabelText('Theme');
  await userEvent.selectOptions(theme, 'Dark');
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(localStorage.getItem('bugreplay-theme')).toBe('dark');
  await userEvent.selectOptions(theme, 'System');
  expect(document.documentElement.dataset.theme).toBeUndefined();
  expect(localStorage.getItem('bugreplay-theme')).toBeNull();
});

test('a reload restores the login from the cookie, and logging out ends it', async () => {
  loggedIn();
  routes['POST /api/auth/logout'] = () => ({ status: 200 });
  await openPage('/');
  await screen.findByText(user.email);

  await userEvent.click(screen.getByRole('button', { name: 'Log out' }));
  await screen.findByRole('heading', { name: /^Stop guessing/ });
  expect(calls).toContain('POST /api/auth/logout');
  expect(localStorage.getItem('bugreplay-may-be-signed-in')).toBeNull();
});

test('a failed logout does not pretend that it worked', async () => {
  loggedIn();
  routes['POST /api/auth/logout'] = () => ({ status: 500 });
  await openPage('/');
  await userEvent.click(await screen.findByRole('button', { name: 'Log out' }));
  expect((await screen.findByRole('alert')).textContent).toContain('You are still logged in');
});

test('an expired access token is renewed once and the request is repeated', async () => {
  loggedIn();
  let refreshes = 0;
  routes['POST /api/auth/refresh'] = () => loginReply(`token-${++refreshes}`);
  routes['GET /api/auth/me'] = ({ authorization }) =>
    authorization === 'Bearer token-2' ? { status: 200, body: user } : loggedOut;
  await openPage('/');
  await screen.findByText(user.email);
  expect(refreshes).toBe(2);
});

test('refreshes at the same moment share one request', async () => {
  routes['POST /api/auth/refresh'] = () => loginReply();
  const { refreshSession } = await import('./lib/session.ts');
  expect(await Promise.all([refreshSession(), refreshSession()])).toEqual(['token-1', 'token-1']);
  expect(calls).toEqual(['POST /api/auth/refresh']);
});

test('a server problem offers a retry and does not log the user out', async () => {
  loggedIn();
  routes['POST /api/auth/refresh'] = () => ({ status: 500 });
  await openPage('/');
  const retry = await screen.findByRole('button', { name: 'Try again' });

  loggedIn();
  await userEvent.click(retry);
  await screen.findByText(user.email);
});

test('registration checks the form before sending it', async () => {
  await openPage('/register');
  await userEvent.type(await screen.findByLabelText('Email'), 'ana@example.test');
  await userEvent.type(screen.getByLabelText('Password'), 'short');
  await userEvent.click(screen.getByRole('button', { name: 'Create account' }));

  const field = screen.getByLabelText('Password');
  await waitFor(() => expect(field.getAttribute('aria-invalid')).toBe('true'));
  expect(document.activeElement).toBe(field);
  expect(calls).not.toContain('POST /api/auth/register');
});

test('login shows the server message, then opens the home page', async () => {
  const message = 'The email or password is wrong';
  routes['POST /api/auth/login'] = () => ({ status: 401, body: { error: message } });
  await openPage('/login');
  await userEvent.type(await screen.findByLabelText('Email'), user.email);
  await userEvent.type(screen.getByLabelText('Password'), 'a password');
  await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
  expect((await screen.findByRole('alert')).textContent).toBe(message);

  loggedIn();
  routes['POST /api/auth/login'] = () => loginReply();
  await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
  await screen.findByRole('heading', { name: 'Projects' });
});

test('the next user never sees data loaded for the previous one', async () => {
  loggedIn();
  const project = { id: randomUUID(), name: 'Private shop', role: 'owner' };
  routes['GET /api/projects'] = () => ({ status: 200, body: { projects: [project] } });
  await openPage('/');
  await screen.findByText('Private shop');

  // The second user's own list fails to load, so anything shown would come from the old cache.
  routes['GET /api/projects'] = () => ({ status: 403 });
  const { signedIn } = await import('./lib/session.ts');
  act(() => signedIn({ accessToken: 'token-2', user: { id: randomUUID(), email: 'b@b.test' } }));
  await screen.findByRole('alert');
  expect(screen.queryByText('Private shop')).toBeNull();
});

import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import {
  calls,
  loggedIn,
  loginReply,
  openPage,
  routes,
  setUpFakeApi,
  user,
} from '../test/open-app.tsx';

setUpFakeApi();

const type = async (label: string, text: string) =>
  userEvent.type(await screen.findByLabelText(label), text);
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));

test('someone who forgot their password asks for a link, and learns nothing about accounts', async () => {
  const bodies: unknown[] = [];
  routes['POST /api/auth/password/forgot'] = ({ body }) => {
    bodies.push(body);
    return { status: 202 };
  };
  await openPage('/login');
  await userEvent.click(await screen.findByRole('link', { name: 'Forgot your password?' }));
  await type('Email', 'Ana@example.test ');
  await click('Send the link');
  expect((await screen.findByText(/has an account, an email/)).textContent).toContain(
    'If ana@example.test has an account',
  );
  expect(bodies).toEqual([{ email: 'ana@example.test' }]);
});

test('a one-time link sets a password and opens the projects', async () => {
  const bodies: unknown[] = [];
  routes['POST /api/auth/password/reset'] = ({ body }) => {
    bodies.push(body);
    return loginReply();
  };
  await openPage('/new-password#the-secret');
  await type('New password', 'short');
  await click('Save and log in');
  await waitFor(() =>
    expect(screen.getByLabelText('New password').getAttribute('aria-invalid')).toBe('true'),
  );
  expect(bodies).toEqual([]);

  loggedIn();
  await type('New password', ' and long enough');
  await click('Save and log in');
  await screen.findByRole('heading', { name: 'Projects' });
  expect(bodies).toEqual([{ token: 'the-secret', password: 'short and long enough' }]);
  // The secret must not be part of any address.
  expect(calls.join()).not.toContain('the-secret');
});

test('a link that no longer works says so', async () => {
  const error = 'This link no longer works. Ask for a new one';
  routes['POST /api/auth/password/reset'] = () => ({
    status: 400,
    body: { error, code: 'link_expired' },
  });
  await openPage('/new-password#used');
  await type('New password', 'long enough password');
  await click('Save and log in');
  expect((await screen.findByRole('alert')).textContent).toBe(error);
});

test('the account page changes the password, and keeps none of them on the screen', async () => {
  loggedIn();
  const message = 'This is not your current password';
  routes['POST /api/auth/password'] = () => ({
    status: 400,
    body: { error: message, code: 'wrong_password', fields: { currentPassword: message } },
  });
  await openPage('/');
  await userEvent.click(await screen.findByRole('link', { name: `Account of ${user.email}` }));
  await type('Current password', 'wrong');
  await type('New password', 'a much better one');
  await click('Change password');
  await screen.findByText(message);
  expect(document.activeElement).toBe(screen.getByLabelText('Current password'));

  routes['POST /api/auth/password'] = () => loginReply('token-2');
  await click('Change password');
  await screen.findByText('Your password was changed.');
  for (const label of ['Current password', 'New password']) {
    expect(screen.getByLabelText<HTMLInputElement>(label).value).toBe('');
  }
});

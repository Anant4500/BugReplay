import { randomUUID } from 'node:crypto';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { calls, loggedIn, openPage, routes, setUpFakeApi } from '../test/open-app.tsx';

setUpFakeApi();

const id = randomUUID();
const path = `/api/sessions/${id}`;
const projectId = randomUUID();
const token = 'a'.repeat(43);
const expiresAt = '2027-01-05T10:00:00.000Z';
const recording = {
  startUrl: 'https://shop.test/cart',
  browser: 'Chrome on Windows',
  startedAt: '2026-12-28T10:00:00.000Z',
  lastSeenAt: '2026-12-28T10:03:20.000Z',
};

async function openRecording(share: object | null = null, canDelete = false) {
  loggedIn();
  routes[`GET ${path}`] = () => ({
    status: 200,
    body: { ...recording, id, projectId, share, canDelete, keptUntil: expiresAt },
  });
  routes[`GET ${path}/chunks`] = () => ({ status: 200, body: { chunks: [], nextAfter: null } });
  await openPage(`/recordings/${id}`);
  await userEvent.click(await screen.findByRole('button', { name: 'Share' }, { timeout: 4000 }));
}

test('creates a link, shows it once, and stops it', async () => {
  let sent: unknown;
  routes[`POST ${path}/share`] = ({ body }) => {
    sent = body;
    return { status: 201, body: { token, expiresAt } };
  };
  routes[`DELETE ${path}/share`] = () => ({ status: 204 });
  await openRecording();
  await userEvent.selectOptions(screen.getByLabelText('The link works for'), '1 day');
  await userEvent.click(screen.getByRole('button', { name: 'Create link' }));

  const link = await screen.findByLabelText<HTMLInputElement>('Link');
  expect(link.value).toBe(`${window.location.origin}/shared#${token}`);
  expect(sent).toEqual({ days: 1 });
  screen.getByText(/^Shared until/);

  await userEvent.click(screen.getByRole('button', { name: 'Stop sharing' }));
  await userEvent.click(screen.getByRole('button', { name: 'Stop sharing now' }));
  await screen.findByRole('button', { name: 'Create link' });
  expect(screen.queryByLabelText('Link')).toBeNull();
  expect(screen.queryByText(/^Shared until/)).toBeNull();
});

test('an earlier link is not shown again, and replacing it needs a confirmation', async () => {
  routes[`POST ${path}/share`] = () => ({ status: 201, body: { token, expiresAt } });
  await openRecording({ expiresAt });
  screen.getByText(/It was shown only once/);
  expect(screen.queryByLabelText('Link')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Create a new link' }));
  expect(calls).not.toContain(`POST ${path}/share`);
  await userEvent.click(screen.getByRole('button', { name: 'Replace the link' }));
  await screen.findByLabelText('Link');
});

test('a problem while creating is shown', async () => {
  routes[`POST ${path}/share`] = () => ({ status: 500, body: { error: 'Internal server error' } });
  await openRecording();
  await userEvent.click(screen.getByRole('button', { name: 'Create link' }));
  expect((await screen.findByRole('alert')).textContent).toBe('Internal server error');
});

test('the public page needs no login and sends the secret only in a header', async () => {
  const headers: (string | undefined)[] = [];
  routes['GET /api/shared'] = ({ authorization }) => {
    headers.push(authorization);
    return { status: 200, body: { ...recording, expiresAt } };
  };
  routes['GET /api/shared/chunks'] = ({ authorization }) => {
    headers.push(authorization);
    return { status: 200, body: { chunks: [], nextAfter: null } };
  };
  await openPage(`/shared#${token}`);
  await screen.findByRole('heading', { name: recording.startUrl }, { timeout: 4000 });
  await waitFor(() => expect(headers).toEqual([`Share ${token}`, `Share ${token}`]));
  // No login is even tried, and there is no way into the dashboard.
  expect(calls).toEqual(['GET /api/shared', 'GET /api/shared/chunks']);
  expect(screen.queryByRole('link')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
});

test('a link that ended says so, and not "log in"', async () => {
  routes['GET /api/shared'] = () => ({
    status: 404,
    body: { error: 'This link no longer works', code: 'not_found' },
  });
  await openPage(`/shared#${token}`);
  await screen.findByRole('heading', { name: 'This link no longer works' }, { timeout: 4000 });
  expect(calls).toEqual(['GET /api/shared']);
});

test('the owner deletes a recording after confirming, and lands on the list', async () => {
  routes[`DELETE ${path}`] = () => ({ status: 204 });
  await openRecording(null, true);
  await screen.findByText(/^Kept until/);
  await userEvent.click(screen.getByRole('button', { name: 'Delete recording' }));
  expect(calls).not.toContain(`DELETE ${path}`);
  await userEvent.click(screen.getByRole('button', { name: 'Delete it now' }));
  await waitFor(() => expect(calls).toContain(`GET /api/projects/${projectId}`));
  expect(calls).toContain(`DELETE ${path}`);
  expect(screen.queryByRole('button', { name: 'Delete recording' })).toBeNull();
});

test('members see how long a recording is kept, but no delete button', async () => {
  await openRecording();
  await screen.findByText(/^Kept until/);
  expect(screen.queryByRole('button', { name: 'Delete recording' })).toBeNull();
});

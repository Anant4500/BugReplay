import { randomUUID } from 'node:crypto';
import type { ErrorDetail } from '@bugreplay/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test } from 'vitest';
import { loggedIn, openPage, routes, setUpFakeApi, user } from '../test/open-app.tsx';

setUpFakeApi();

const projectId = randomUUID();
const sessionId = randomUUID();
let error: ErrorDetail;

const list = (path = '') => `GET /api/projects/${projectId}/errors${path}`;
const page =
  (errors: object[], nextCursor: string | null = null) =>
  () => ({
    status: 200,
    body: { errors, nextCursor },
  });

beforeEach(() => {
  loggedIn();
  error = {
    id: randomUUID(),
    projectId,
    type: 'TypeError',
    message: 'x is undefined',
    file: 'checkout.js',
    count: 1500,
    status: 'open',
    firstSeenAt: '2026-12-01T10:00:00.000Z',
    lastSeenAt: '2026-12-02T10:00:00.000Z',
    stack: 'at pay (checkout.js)',
    sessionCount: 40,
    sessions: [
      {
        sessionId,
        startUrl: 'https://shop.test/cart',
        browser: 'Chrome on Windows',
        occurredAt: '2026-12-02T09:59:58.000Z',
        receivedAt: '2026-12-02T10:00:00.000Z',
      },
    ],
  };
  routes[`GET /api/projects/${projectId}`] = () => ({
    status: 200,
    body: {
      id: projectId,
      name: 'My shop',
      role: 'owner',
      publicKey: 'pk_first',
      allowedOrigins: [],
      emailAlerts: true,
      members: [{ userId: user.id, email: user.email, role: 'owner' }],
    },
  });
  const path = `/api/errors/${error.id}`;
  routes[`GET ${path}`] = () => ({ status: 200, body: error });
  routes[`PATCH ${path}`] = ({ body }) => {
    error = { ...error, ...(body as Partial<ErrorDetail>) };
    return { status: 200, body: error };
  };
});

test('open errors are listed first, with their count, and lead to their page', async () => {
  routes[list('?status=open')] = page([error]);
  await openPage(`/projects/${projectId}/errors`);
  const row = await screen.findByRole('link', { name: 'x is undefined' });
  screen.getByText(/^1.?500 times$/);
  await userEvent.click(row);
  await screen.findByRole('heading', { name: 'x is undefined', level: 1 });
  screen.getByText(/Recorded in 40 visits. These are the latest 1./);
  screen.getByText('at pay (checkout.js)');
  screen.getByText('TypeError in checkout.js');
});

test('the filter asks the server, and empty lists say what is missing', async () => {
  routes[list('?status=open')] = page([]);
  routes[list('?status=resolved')] = page([{ ...error, status: 'resolved', count: 1 }], 'abc');
  routes[list('?status=resolved&cursor=abc')] = page([
    { ...error, id: randomUUID(), message: 'older' },
  ]);
  await openPage(`/projects/${projectId}/errors`);
  await screen.findByText('No open errors.');
  await userEvent.selectOptions(screen.getByLabelText('Show'), 'Resolved');
  await screen.findByText('1 time');
  await userEvent.click(screen.getByRole('button', { name: 'Show older errors' }));
  await screen.findByRole('link', { name: 'older' });
});

test('the link to a recording contains the moment of the error', async () => {
  await openPage(`/errors/${error.id}`);
  const link = await screen.findByRole('link', { name: 'shop.test/cart' });
  expect(link.getAttribute('href')).toBe(
    `/recordings/${sessionId}?at=${Date.parse('2026-12-02T09:59:58.000Z')}`,
  );
});

test('the status can be changed, and changed back', async () => {
  await openPage(`/errors/${error.id}`);
  const section = within(await screen.findByRole('region', { name: 'Status' }));
  const click = (name: string) => userEvent.click(section.getByRole('button', { name }));
  await click('Mark as resolved');
  await section.findByText('Resolved.');
  expect(section.queryByRole('button', { name: 'Ignore' })).toBeNull();
  await click('Open again');
  await section.findByText('Open.');
  await click('Ignore');
  await section.findByText('Ignored.');
});

test('a failed change keeps the old status and says why', async () => {
  routes[`PATCH /api/errors/${error.id}`] = () => ({
    status: 500,
    body: { error: 'Internal server error' },
  });
  await openPage(`/errors/${error.id}`);
  await userEvent.click(await screen.findByRole('button', { name: 'Ignore' }));
  expect((await screen.findByRole('alert')).textContent).toBe('Internal server error');
  screen.getByText('Open.');
});

test('a missing or private error says so', async () => {
  await openPage(`/errors/${randomUUID()}`);
  await screen.findByRole('heading', { name: 'Error not found' });
});

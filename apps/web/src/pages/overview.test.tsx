import { randomUUID } from 'node:crypto';
import type { Overview } from '@bugreplay/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test } from 'vitest';
import { loggedIn, openPage, routes, setUpFakeApi, user } from '../test/open-app.tsx';

setUpFakeApi();

const id = randomUUID();
const path = `/api/projects/${id}`;
const timeZone = encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone);
const error = {
  id: randomUUID(),
  type: 'TypeError',
  message: 'x is undefined',
  file: 'checkout.js',
  count: 53,
  status: 'open' as const,
  firstSeenAt: new Date(Date.now() - 3_600_000).toISOString(),
  lastSeenAt: new Date(Date.now() - 130_000).toISOString(),
};
let overview: Overview;
let sessions: object[];
let errors: object[];

beforeEach(() => {
  loggedIn();
  overview = {
    days: Array.from({ length: 14 }, (_, i) => ({
      day: `2026-12-${17 + i}`,
      recordings: i,
      withError: i === 13 ? 2 : 0,
    })),
    openErrors: 1,
    newErrors: 1,
    topNewError: error,
  };
  errors = [error];
  sessions = [
    {
      id: randomUUID(),
      startUrl: 'https://shop.test/cart',
      browser: 'Chrome on Windows',
      startedAt: '2026-12-28T10:00:00.000Z',
      lastSeenAt: '2026-12-28T10:03:20.000Z',
      strip: null,
    },
  ];
  const project = {
    id,
    name: 'My shop',
    role: 'owner',
    publicKey: 'pk_first',
    allowedOrigins: [],
    emailAlerts: true,
    members: [{ userId: user.id, email: user.email, role: 'owner' }],
  };
  routes[`GET ${path}`] = () => ({ status: 200, body: project });
  routes['GET /api/projects'] = () => ({ status: 200, body: { projects: [project] } });
  routes[`GET ${path}/overview?timeZone=${timeZone}`] = () => ({ status: 200, body: overview });
  routes[`GET ${path}/sessions`] = () => ({ status: 200, body: { sessions, nextCursor: null } });
  routes[`GET ${path}/errors?status=open`] = () => ({
    status: 200,
    body: { errors, nextCursor: null },
  });
});

test('starts with what is new and broken, and leads there', async () => {
  await openPage(`/projects/${id}`);
  await screen.findByRole('heading', { name: 'One new error since yesterday', level: 1 });
  screen.getByText(/TypeError in checkout.js. It happened 53 times, the last time 2 minutes ago/);
  expect(screen.getByRole('link', { name: 'Look at the error' }).getAttribute('href')).toBe(
    `/errors/${error.id}`,
  );
  await screen.findByRole('link', { name: 'x is undefined' });
  screen.getByRole('link', { name: 'shop.test/cart' });
  // The chart in words.
  screen.getByText(/30.*: 13, 2 with an error/);
});

test('the sidebar shows the project, where I am, and the number of open errors', async () => {
  await openPage(`/projects/${id}`);
  const nav = within(await screen.findByRole('navigation', { name: 'Project' }));
  expect(nav.getByRole('link', { name: 'Overview' }).getAttribute('aria-current')).toBe('page');
  await userEvent.click(await nav.findByRole('link', { name: /^Errors ?, ?1 open$/ }));
  await screen.findByRole('heading', { name: 'Errors', level: 1 });
  expect(nav.getByRole('link', { name: 'Overview' }).getAttribute('aria-current')).toBeNull();
  await waitFor(() => expect(screen.getAllByText('My shop').length).toBeGreaterThan(0));
});

test('good news is said too', async () => {
  overview = { ...overview, openErrors: 0, newErrors: 0, topNewError: null };
  errors = [];
  await openPage(`/projects/${id}`);
  await screen.findByRole('heading', { name: 'No new errors since yesterday' });
  await screen.findByText('Nothing is broken right now.');
});

test('a new project shows the way to its first recording', async () => {
  overview = { ...overview, openErrors: 0, newErrors: 0, topNewError: null };
  sessions = [];
  errors = [];
  await openPage(`/projects/${id}`);
  await screen.findByRole('heading', { name: 'Waiting for the first visit' });
  await userEvent.click(screen.getByRole('link', { name: 'Open the settings' }));
  await screen.findByRole('heading', { name: 'Settings', level: 1 });
});

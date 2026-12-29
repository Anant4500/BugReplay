import { randomUUID } from 'node:crypto';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test } from 'vitest';
import { formatLength } from '../lib/sessions.ts';
import { calls, loggedIn, openPage, routes, setUpFakeApi, user } from '../test/open-app.tsx';

setUpFakeApi();

const id = randomUUID();
const list = `GET /api/projects/${id}/sessions`;
const recording = (startUrl: string) => ({
  id: randomUUID(),
  startUrl,
  browser: 'Chrome on Windows',
  startedAt: '2026-12-28T10:00:00.000Z',
  lastSeenAt: '2026-12-28T10:03:20.000Z',
  strip: { bars: [100, 0, 50], errors: startUrl.endsWith('/new') ? [2] : [] },
});
const page =
  (urls: string[], nextCursor: string | null = null) =>
  () => ({
    status: 200,
    body: { sessions: urls.map(recording), nextCursor },
  });

beforeEach(() => {
  loggedIn();
  routes[`GET /api/projects/${id}`] = () => ({
    status: 200,
    body: {
      id,
      name: 'My shop',
      role: 'owner',
      publicKey: 'pk_first',
      allowedOrigins: [],
      emailAlerts: true,
      members: [{ userId: user.id, email: user.email, role: 'owner' }],
    },
  });
});

test('shows recordings and loads older ones below them', async () => {
  routes[list] = page(['https://shop.test/new'], 'abc');
  routes[`${list}?cursor=abc`] = page(['https://shop.test/old']);
  await openPage(`/projects/${id}/recordings`);
  await screen.findByText('shop.test/new');
  screen.getByText('3 min 20 s');
  screen.getByText('Chrome on Windows');
  // The red bar is only for the eye, so the error is also said in words.
  screen.getByRole('link', { name: 'shop.test/new, with an error' });

  await userEvent.click(screen.getByRole('button', { name: 'Show older recordings' }));
  await screen.findByText('shop.test/old');
  screen.getByText('shop.test/new');
  expect(screen.queryByRole('button', { name: 'Show older recordings' })).toBeNull();
});

test('a new project explains how to get its first recording', async () => {
  routes[list] = page([]);
  await openPage(`/projects/${id}/recordings`);
  await screen.findByText(/No recordings yet/);
  await userEvent.click(screen.getByRole('link', { name: 'settings' }));
  await screen.findByRole('heading', { name: 'Project key' });
});

test('the search asks the server and says when nothing matches', async () => {
  routes[list] = page(['https://shop.test/home']);
  routes[`${list}?search=%2Fcart`] = page([]);
  await openPage(`/projects/${id}/recordings`);
  await screen.findByText('shop.test/home');
  await userEvent.type(screen.getByLabelText('First page contains'), ' /cart {Enter}');
  await screen.findByText(/No recordings match/);
  expect(screen.queryByText(/No recordings yet/)).toBeNull();
});

test('the period is sent as a date', async () => {
  routes[list] = page([]);
  await openPage(`/projects/${id}/recordings`);
  await screen.findByText(/No recordings yet/);
  await userEvent.selectOptions(screen.getByLabelText('Recorded'), 'Last 7 days');
  await expect.poll(() => calls.find((call) => call.startsWith(`${list}?from=`))).toBeTruthy();
  const from = new URL(calls.at(-1)!.split(' ')[1]!, 'http://x').searchParams.get('from')!;
  expect(Date.now() - Date.parse(from)).toBeCloseTo(7 * 24 * 60 * 60_000, -4);
});

test('a problem is shown', async () => {
  routes[list] = () => ({ status: 403, body: { error: 'Something is wrong' } });
  await openPage(`/projects/${id}/recordings`);
  expect((await screen.findByRole('alert')).textContent).toBe('Something is wrong');
});

test.each([
  [0, 'Under 5 s'],
  [42, '42 s'],
  [60, '1 min'],
  [200, '3 min 20 s'],
  [-5, 'Under 5 s'],
])('%i seconds is written as "%s"', (seconds, expected) => {
  const start = Date.parse('2026-12-28T10:00:00Z');
  expect(
    formatLength(new Date(start).toISOString(), new Date(start + seconds * 1000).toISOString()),
  ).toBe(expected);
});

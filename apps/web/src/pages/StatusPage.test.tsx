import type { HealthResponse } from '@bugreplay/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { StatusPage } from './StatusPage.tsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderWith(fetchMock: () => Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn(fetchMock));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <StatusPage />
    </QueryClientProvider>,
  );
}

const respond = (status: number, body: HealthResponse) => () =>
  Promise.resolve(Response.json(body, { status }));

test('shows that every service is running', async () => {
  renderWith(
    respond(200, { status: 'ok', checks: { database: 'up', redis: 'up', storage: 'up' } }),
  );
  await screen.findByText('All services are running');
  expect(screen.getAllByText('Running')).toHaveLength(3);
});

test('shows which service is down', async () => {
  const checks = { database: 'up', redis: 'down', storage: 'up' } as const;
  renderWith(respond(503, { status: 'unavailable', checks }));
  await screen.findByText('Some services are down');
  expect(screen.getByText('Redis').parentElement?.textContent).toContain('Down');
});

test('says so when the API cannot be reached', async () => {
  renderWith(() => Promise.reject(new TypeError('Failed to fetch')));
  await screen.findByText('Cannot reach the API');
});

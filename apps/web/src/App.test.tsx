import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

type Reply = { status: number; body?: unknown };
type Handler = (request: IncomingMessage) => Reply;

const user = { id: randomUUID(), email: 'ana@example.test' };
const login = (accessToken = 'token-1') => ({ status: 200, body: { accessToken, user } });
const loggedOut: Reply = { status: 401, body: { error: 'Please log in' } };

let server: Server;
let routes: Record<string, Handler>;
let calls: string[];

// A small real server, so axios, fetch and the retry logic all run for real.
beforeEach(async () => {
  calls = [];
  routes = { 'POST /api/auth/refresh': () => loggedOut };
  server = createServer((request, response) => {
    const headers = {
      'Access-Control-Allow-Origin': window.location.origin,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Headers': 'authorization, content-type',
      'Content-Type': 'application/json',
    };
    if (request.method === 'OPTIONS') return void response.writeHead(204, headers).end();
    const key = `${request.method} ${request.url}`;
    calls.push(key);
    const reply = routes[key]?.(request) ?? { status: 404 };
    response.writeHead(reply.status, headers).end(JSON.stringify(reply.body ?? {}));
  });
  await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
  vi.stubEnv('VITE_API_URL', `http://localhost:${(server.address() as AddressInfo).port}`);
  // jsdom has no browser locks.
  vi.stubGlobal('navigator', {
    ...window.navigator,
    userAgent: window.navigator.userAgent,
    locks: { request: (_name: string, run: () => unknown) => Promise.resolve(run()) },
  });
  // Each test starts with a fresh session, as a newly opened page does.
  vi.resetModules();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  server.closeAllConnections();
  server.close();
});

async function openPage(path: string) {
  const { App } = await import('./App.tsx');
  const { restoreSession } = await import('./lib/session.ts');
  restoreSession();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test('a visitor without a login is sent to the login page', async () => {
  await openPage('/');
  await screen.findByRole('heading', { name: 'Log in' });
});

test('a reload restores the login from the cookie, and logging out ends it', async () => {
  routes['POST /api/auth/refresh'] = () => login();
  routes['GET /api/auth/me'] = () => ({ status: 200, body: user });
  routes['POST /api/auth/logout'] = () => ({ status: 200 });
  await openPage('/');
  await screen.findByText(user.email);

  await userEvent.click(screen.getByRole('button', { name: 'Log out' }));
  await screen.findByRole('heading', { name: 'Log in' });
  expect(calls).toContain('POST /api/auth/logout');
});

test('a failed logout does not pretend that it worked', async () => {
  routes['POST /api/auth/refresh'] = () => login();
  routes['GET /api/auth/me'] = () => ({ status: 200, body: user });
  routes['POST /api/auth/logout'] = () => ({ status: 500 });
  await openPage('/');
  await userEvent.click(await screen.findByRole('button', { name: 'Log out' }));
  expect((await screen.findByRole('alert')).textContent).toContain('You are still logged in');
});

test('an expired access token is renewed once and the request is repeated', async () => {
  let refreshes = 0;
  routes['POST /api/auth/refresh'] = () => login(`token-${++refreshes}`);
  routes['GET /api/auth/me'] = (request) =>
    request.headers.authorization === 'Bearer token-2' ? { status: 200, body: user } : loggedOut;
  await openPage('/');
  await screen.findByText(user.email);
  expect(refreshes).toBe(2);
});

test('refreshes at the same moment share one request', async () => {
  routes['POST /api/auth/refresh'] = () => login();
  const { refreshSession } = await import('./lib/session.ts');
  expect(await Promise.all([refreshSession(), refreshSession()])).toEqual(['token-1', 'token-1']);
  expect(calls).toEqual(['POST /api/auth/refresh']);
});

test('a server problem offers a retry and does not log the user out', async () => {
  routes['POST /api/auth/refresh'] = () => ({ status: 500 });
  await openPage('/');
  const retry = await screen.findByRole('button', { name: 'Try again' });

  routes['POST /api/auth/refresh'] = () => login();
  routes['GET /api/auth/me'] = () => ({ status: 200, body: user });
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
  routes['GET /api/auth/me'] = () => ({ status: 200, body: user });
  await openPage('/login');
  await userEvent.type(await screen.findByLabelText('Email'), user.email);
  await userEvent.type(screen.getByLabelText('Password'), 'a password');
  await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
  expect((await screen.findByRole('alert')).textContent).toBe(message);

  routes['POST /api/auth/login'] = () => login();
  await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
  await screen.findByRole('heading', { name: 'Projects' });
});

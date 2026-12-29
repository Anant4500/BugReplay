import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { text } from 'node:stream/consumers';
import { cleanup, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, vi } from 'vitest';

export type Reply = { status: number; body?: unknown };
type Handler = (request: { authorization: string | undefined; body: unknown }) => Reply;

export const user = { id: randomUUID(), email: 'ana@example.test' };
export const loginReply = (accessToken = 'token-1', as = user): Reply => ({
  status: 200,
  body: { accessToken, user: as },
});
export const loggedOut: Reply = { status: 401, body: { error: 'Please log in' } };

/** The fake API's answers, by "METHOD /path". Tests change them as they go. */
export let routes: Record<string, Handler>;
/** Every request the page made, in order. */
export let calls: string[];

let server: Server;

/** Makes the API treat the visitor as logged in, with no projects. */
export function loggedIn(): void {
  localStorage.setItem('bugreplay-may-be-signed-in', '1');
  routes['POST /api/auth/refresh'] = () => loginReply();
  routes['GET /api/auth/me'] = () => ({ status: 200, body: user });
  routes['GET /api/projects'] = () => ({ status: 200, body: { projects: [] } });
}

/** Call once per test file. A small real server lets axios, fetch and retries run for real. */
export function setUpFakeApi(): void {
  beforeEach(async () => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
    calls = [];
    routes = { 'POST /api/auth/refresh': () => loggedOut };
    server = createServer((request, response) => {
      const headers = {
        'Access-Control-Allow-Origin': window.location.origin,
        'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Allow-Headers': 'authorization, content-type',
        'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE',
        'Content-Type': 'application/json',
      };
      if (request.method === 'OPTIONS') return void response.writeHead(204, headers).end();
      void text(request).then((raw) => {
        const key = `${request.method} ${request.url}`;
        calls.push(key);
        const body: unknown = raw ? JSON.parse(raw) : undefined;
        const { authorization } = request.headers;
        const reply = routes[key]?.({ authorization, body }) ?? { status: 404 };
        response.writeHead(reply.status, headers).end(JSON.stringify(reply.body ?? {}));
      });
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
}

export async function openPage(path: string): Promise<void> {
  const { App } = await import('../App.tsx');
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

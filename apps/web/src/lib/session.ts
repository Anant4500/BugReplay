import { authResponseSchema, type AuthResponse, type User } from '@bugreplay/shared';
import { useSyncExternalStore } from 'react';

export const apiUrl =
  (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:4000';

export type Session =
  | { status: 'loading' }
  | { status: 'signed-in'; user: User }
  | { status: 'signed-out' }
  /** The API could not answer, so we do not know. The user must not be logged out for this. */
  | { status: 'unknown' };

// The access token lives only in this variable. Unlike localStorage, it is gone when the page
// closes, and other scripts cannot simply look it up.
let accessToken: string | null = null;
let session: Session = { status: 'loading' };
let refreshing: Promise<string | null> | null = null;
const listeners = new Set<() => void>();
const channel = new BroadcastChannel('bugreplay-session');

/** Not a login, only a hint that one may exist. It saves new visitors a wait. */
const HINT_KEY = 'bugreplay-may-be-signed-in';

function rememberHint(status: Session['status']): void {
  try {
    if (status === 'signed-in') localStorage.setItem(HINT_KEY, '1');
    if (status === 'signed-out') localStorage.removeItem(HINT_KEY);
  } catch {
    // Storage can be blocked. Then the home page shows for a moment before the projects.
  }
}

export function mayBeSignedIn(): boolean {
  try {
    return localStorage.getItem(HINT_KEY) !== null;
  } catch {
    return false;
  }
}

function setSession(next: Session, token: string | null): void {
  session = next;
  rememberHint(next.status);
  accessToken = token;
  listeners.forEach((listener) => listener());
}

// Logging out in one tab logs out the others too.
channel.onmessage = (event: MessageEvent<unknown>) => {
  if (event.data === 'signed-out') setSession({ status: 'signed-out' }, null);
};

export const getAccessToken = () => accessToken;

export function signedIn({ accessToken: token, user }: AuthResponse): void {
  setSession({ status: 'signed-in', user }, token);
}

export function signedOut(): void {
  setSession({ status: 'signed-out' }, null);
  channel.postMessage('signed-out');
}

async function requestRefresh(): Promise<string | null> {
  const response = await fetch(`${apiUrl}/api/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
    // Lets the new cookie arrive even if the user reloads the page in the middle of this.
    keepalive: true,
  });
  if (response.status === 401) {
    setSession({ status: 'signed-out' }, null);
    return null;
  }
  if (!response.ok) throw new Error(`Refresh failed with ${response.status}`);
  const login = authResponseSchema.parse(await response.json());
  signedIn(login);
  return login.accessToken;
}

/**
 * Gets a new access token, or null if the user must log in. Each refresh token works once, so two
 * refreshes with the same cookie would end the login. The shared promise covers this tab, and the
 * browser lock covers the other tabs.
 */
export function refreshSession(): Promise<string | null> {
  refreshing ??= navigator.locks
    .request('bugreplay-refresh', requestRefresh)
    .catch((error: unknown) => {
      if (session.status === 'loading') setSession({ status: 'unknown' }, null);
      throw error;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/** Looks once whether the cookie still holds a login. Public pages never call it. */
export function startSession(): void {
  if (session.status === 'loading' && !refreshing) restoreSession();
}

export function restoreSession(): void {
  setSession({ status: 'loading' }, null);
  refreshSession().catch(() => {
    // The 'unknown' status already tells the user.
  });
}

export function useSession(): Session {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => session,
  );
}

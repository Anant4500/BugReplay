import { userSchema } from '@bugreplay/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, Outlet } from 'react-router';
import { api, authApi, toErrorResponse } from '../lib/api.ts';
import { signedOut } from '../lib/session.ts';
import { Button } from './Button.tsx';

async function fetchMe() {
  const { data } = await api.get<unknown>('/api/auth/me');
  return userSchema.parse(data);
}

/** The frame around pages for people without an account. It has no links into the dashboard. */
export function PublicShell() {
  return (
    <div className="min-h-screen text-slate-900">
      <header className="border-b border-slate-200">
        <p className="mx-auto max-w-7xl px-6 py-5">
          <span className="font-semibold">BugReplay</span>
          <span className="ml-3 text-sm text-slate-600">Shared recording</span>
        </p>
      </header>
      <main className="mx-auto max-w-7xl px-6 py-10">
        <Outlet />
      </main>
    </div>
  );
}

/** The header around every page that needs a login. */
export function AppShell({ wide = false }: { wide?: boolean }) {
  const width = wide ? 'max-w-7xl' : 'max-w-3xl';
  const { data: user } = useQuery({ queryKey: ['me'], queryFn: fetchMe });
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function logOut() {
    setPending(true);
    setProblem(null);
    try {
      await authApi.post('/logout');
      signedOut();
    } catch (error) {
      // Stay logged in: the cookie still works, so saying "logged out" would be wrong.
      setProblem(`You are still logged in. ${toErrorResponse(error).error}`);
      setPending(false);
    }
  }

  return (
    <div className="min-h-screen text-slate-900">
      <header className="border-b border-slate-200">
        <div className={`mx-auto flex ${width} items-center justify-between gap-6 px-6 py-3`}>
          <Link to="/" className="font-semibold">
            BugReplay
          </Link>
          <div className="flex min-w-0 items-center gap-4 text-sm">
            <span className="truncate text-slate-600">{user?.email}</span>
            <Button disabled={pending} onClick={() => void logOut()}>
              Log out
            </Button>
          </div>
        </div>
      </header>
      <main className={`mx-auto ${width} px-6 py-10`}>
        {problem && (
          <p role="alert" className="mb-6 text-red-700">
            {problem}
          </p>
        )}
        <Outlet />
      </main>
    </div>
  );
}

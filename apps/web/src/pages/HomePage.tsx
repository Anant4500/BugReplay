import { userSchema } from '@bugreplay/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, authApi, toErrorResponse } from '../lib/api.ts';
import { signedOut } from '../lib/session.ts';

async function fetchMe() {
  const { data } = await api.get<unknown>('/api/auth/me');
  return userSchema.parse(data);
}

export function HomePage() {
  const queryClient = useQueryClient();
  const { data: user, isError } = useQuery({ queryKey: ['me'], queryFn: fetchMe, retry: false });
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function logOut() {
    setPending(true);
    setProblem(null);
    try {
      await authApi.post('/logout');
      signedOut();
      // The next person on this computer must not see this user's data.
      queryClient.clear();
    } catch (error) {
      // Stay logged in: the cookie still works, so saying "logged out" would be wrong.
      setProblem(`You are still logged in. ${toErrorResponse(error).error}`);
      setPending(false);
    }
  }

  return (
    <div className="min-h-screen text-slate-900">
      <header className="border-b border-slate-200">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-6 py-3">
          <span className="font-semibold">BugReplay</span>
          <div className="flex min-w-0 items-center gap-4 text-sm">
            <span className="truncate text-slate-600">{user?.email}</span>
            <button
              type="button"
              disabled={pending}
              onClick={() => void logOut()}
              className="shrink-0 rounded-md border border-slate-400 px-3 py-1.5 font-medium hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-60"
            >
              Log out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-6 py-12">
        {problem && (
          <p role="alert" className="mb-6 text-red-700">
            {problem}
          </p>
        )}
        {isError && (
          <p role="alert" className="mb-6 text-red-700">
            Your account could not be loaded. Reload the page to try again.
          </p>
        )}
        <h1 className="text-2xl font-semibold">Projects</h1>
        <p className="mt-2 text-slate-600">
          You have no projects. Creating projects is the next part to be built.
        </p>
      </main>
    </div>
  );
}

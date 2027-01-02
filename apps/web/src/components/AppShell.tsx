import { userSchema } from '@bugreplay/shared';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Link, Outlet, useLocation, useMatch } from 'react-router';
import { api, authApi, toErrorResponse } from '../lib/api.ts';
import { useOverview } from '../lib/overview.ts';
import { useProjects } from '../lib/projects.ts';
import { signedOut } from '../lib/session.ts';
import { readTheme, saveTheme, type Theme } from '../lib/theme.ts';
import { Button } from './Button.tsx';
import { Icon, type IconName } from './Icon.tsx';
import { Logo } from './Logo.tsx';
import { ShellProjectContext } from './shell-project.ts';

async function fetchMe() {
  const { data } = await api.get<unknown>('/api/auth/me');
  return userSchema.parse(data);
}

/** The frame around pages for people without an account. It has no links into the dashboard. */
export function PublicShell() {
  return (
    <div className="min-h-screen">
      <header className="flex items-baseline gap-3 border-b border-line px-4 py-4 sm:px-7">
        <Logo />
        <span className="text-soft">Shared recording</span>
      </header>
      <main>
        <Outlet />
      </main>
    </div>
  );
}

/** Opens a list of links. The browser does the opening, closing and keyboard. */
function ProjectSwitcher({ projectId }: { projectId: string }) {
  const { data: projects } = useProjects();
  const current = projects?.find(({ id }) => id === projectId);
  return (
    <details className="group relative">
      <summary className="flex min-h-11 list-none items-center justify-between gap-3 rounded-[7px] border border-line bg-panel px-3 font-semibold hover:border-field [&::-webkit-details-marker]:hidden">
        <span className="truncate">{current?.name ?? 'Project'}</span>
        <Icon name="open" className="text-soft group-open:rotate-180" />
      </summary>
      <ul className="absolute inset-x-0 z-10 mt-1 max-h-80 overflow-y-auto rounded-[7px] border border-line bg-panel p-1 shadow-lg">
        {projects?.map(({ id, name }) => (
          <li key={id}>
            <Link
              to={`/projects/${id}`}
              aria-current={id === projectId ? 'true' : undefined}
              className="block rounded-[5px] px-2 py-2 wrap-anywhere hover:bg-sunk aria-[current=true]:font-semibold"
            >
              {name}
            </Link>
          </li>
        ))}
        <li className="mt-1 border-t border-line pt-1">
          <Link to="/" className="block rounded-[5px] px-2 py-2 text-soft hover:bg-sunk">
            All projects
          </Link>
        </li>
      </ul>
    </details>
  );
}

const sections: { path: string; detail?: string; label: string; icon: IconName }[] = [
  { path: '', label: 'Overview', icon: 'overview' },
  { path: '/recordings', detail: '/recordings/', label: 'Recordings', icon: 'recordings' },
  { path: '/errors', detail: '/errors/', label: 'Errors', icon: 'error' },
  { path: '/settings', label: 'Settings', icon: 'settings' },
];

function ProjectNav({ projectId }: { projectId: string }) {
  const { pathname } = useLocation();
  const { data: overview } = useOverview(projectId);
  return (
    <nav aria-label="Project" className="flex flex-col gap-0.5">
      {sections.map(({ path, detail, label, icon }) => {
        const to = `/projects/${projectId}${path}`;
        // One recording or error belongs to its section too.
        const isHere = pathname === to;
        const isInside = detail !== undefined && pathname.startsWith(detail);
        return (
          <Link
            key={label}
            to={to}
            aria-current={isHere ? 'page' : isInside ? 'true' : undefined}
            className="flex min-h-10 items-center gap-3 rounded-[7px] px-3 text-soft hover:text-ink aria-[current]:bg-chosen aria-[current]:font-semibold aria-[current]:text-ink"
          >
            <Icon name={icon} />
            <span className="grow">{label}</span>
            {path === '/errors' && overview && overview.openErrors > 0 && (
              <>
                <span aria-hidden="true" className="font-semibold text-danger tabular-nums">
                  {overview.openErrors}
                </span>
                <span className="sr-only">, {overview.openErrors} open</span>
              </>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

function ThemeSwitch() {
  const id = useId();
  const [theme, setTheme] = useState(readTheme);
  return (
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={id} className="text-soft">
        Theme
      </label>
      <select
        id={id}
        value={theme}
        onChange={(event) => {
          const next = event.target.value as Theme;
          saveTheme(next);
          setTheme(next);
        }}
        className="h-9 rounded-[7px] border border-field bg-panel px-2"
      >
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </div>
  );
}

function Account() {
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
    <div className="mt-auto flex flex-col gap-3 border-t border-line pt-4 text-sm">
      <ThemeSwitch />
      {user && (
        <Link
          to="/account"
          aria-label={`Account of ${user.email}`}
          title={user.email}
          className="truncate text-soft hover:text-ink hover:underline"
        >
          {user.email}
        </Link>
      )}
      <Button disabled={pending} onClick={() => void logOut()}>
        Log out
      </Button>
      {problem && (
        <p role="alert" className="text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}

/** The sidebar beside every page that needs a login. On small screens it is a menu at the top. */
export function AppShell() {
  const location = useLocation();
  const match = useMatch('/projects/:id/*');
  const [shown, setShown] = useState<string | null>(null);
  // Remembers where the menu was opened, so it closes by itself on the next page.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const isOpen = openAt === location.key;
  const menuId = useId();
  const projectId = match?.params.id ?? shown;

  return (
    <div className="min-h-screen lg:flex">
      <header className="border-b border-line bg-side lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-56 lg:shrink-0 lg:flex-col lg:border-r lg:border-b-0">
        <div className="flex min-h-14 items-center justify-between px-4 lg:px-5 lg:pt-3">
          <Link to="/" className="rounded-sm">
            <Logo />
          </Link>
          <button
            type="button"
            aria-expanded={isOpen}
            aria-controls={menuId}
            onClick={() => setOpenAt(isOpen ? null : location.key)}
            className="min-h-11 px-2 font-semibold lg:hidden"
          >
            Menu
          </button>
        </div>
        <div
          id={menuId}
          className={`${isOpen ? 'flex' : 'hidden'} grow flex-col gap-5 px-3.5 pt-2 pb-5 lg:flex lg:min-h-0`}
        >
          {projectId && (
            <>
              {/* The key closes the list after a project was chosen. */}
              <ProjectSwitcher key={location.key} projectId={projectId} />
              <ProjectNav projectId={projectId} />
            </>
          )}
          <Account />
        </div>
      </header>
      <main className="min-w-0 grow">
        <ShellProjectContext value={setShown}>
          <Outlet />
        </ShellProjectContext>
      </main>
    </div>
  );
}

import type { SessionSummary } from '@bugreplay/shared';
import { useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Button } from '../components/Button.tsx';
import { Field } from '../components/Field.tsx';
import { toErrorResponse } from '../lib/api.ts';
import { formatLength, useSessions } from '../lib/sessions.ts';
import { useCurrentProject } from './ProjectLayout.tsx';

const periods = [
  { value: '', label: 'Any time' },
  { value: '1', label: 'Last 24 hours' },
  { value: '7', label: 'Last 7 days' },
];

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function RecordingRow({ session }: { session: SessionSummary }) {
  const { id, startedAt, lastSeenAt, startUrl, browser } = session;
  return (
    <li className="relative py-4 hover:bg-slate-50">
      {/* The link covers the whole row. */}
      <Link
        to={`/recordings/${id}`}
        className="font-medium wrap-anywhere after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-blue-700"
      >
        {startUrl || 'Unknown page'}
      </Link>
      <p className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600">
        <time dateTime={startedAt}>{dateFormat.format(new Date(startedAt))}</time>
        <span>{formatLength(startedAt, lastSeenAt)}</span>
        <span>{browser}</span>
      </p>
    </li>
  );
}

export function RecordingsPage() {
  const project = useCurrentProject();
  const periodId = useId();
  const [days, setDays] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const query = useSessions(project.id, { days, search });
  const sessions = query.data?.pages.flatMap((page) => page.sessions);
  const isFiltered = days !== null || search !== '';

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = new FormData(event.currentTarget).get('search');
    setSearch(typeof text === 'string' ? text.trim() : '');
  }

  return (
    <>
      <div className="mt-6 flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor={periodId} className="block text-sm font-medium">
            Recorded
          </label>
          <select
            id={periodId}
            value={days ?? ''}
            onChange={(event) => setDays(event.target.value ? Number(event.target.value) : null)}
            className="mt-1 h-10.5 rounded-md border border-slate-400 bg-white px-3 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-700"
          >
            {periods.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <form role="search" onSubmit={submitSearch} className="flex grow items-end gap-3">
          <Field label="First page contains" name="search" type="search" placeholder="/cart" />
          <Button type="submit" className="py-2.5">
            Search
          </Button>
        </form>
      </div>

      <section aria-label="Recordings" className="mt-6">
        {query.isError && (
          <p role="alert" className="text-red-700">
            {toErrorResponse(query.error).error}
          </p>
        )}
        {query.isPending && <p role="status">Loading recordings…</p>}
        {sessions?.length === 0 &&
          (isFiltered ? (
            <p>No recordings match. Try another period or address.</p>
          ) : (
            <p>
              No recordings yet. Allow your website and add the code to it in the{' '}
              <Link to="settings" className="font-medium text-blue-700 underline">
                settings
              </Link>
              .
            </p>
          ))}
        {sessions && sessions.length > 0 && (
          <ul className="divide-y divide-slate-200 border-y border-slate-200">
            {sessions.map((session) => (
              <RecordingRow key={session.id} session={session} />
            ))}
          </ul>
        )}
        <div className="mt-5 flex gap-3">
          {query.hasNextPage && (
            <Button disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
              Show older recordings
            </Button>
          )}
          {query.data && (
            <Button disabled={query.isFetching} onClick={() => void query.refetch()}>
              Refresh
            </Button>
          )}
        </div>
      </section>
    </>
  );
}

import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Button } from '../components/Button.tsx';
import { Field } from '../components/Field.tsx';
import { Page, PageTitle } from '../components/Page.tsx';
import { RecordingRow } from '../components/RecordingRow.tsx';
import { Select } from '../components/Select.tsx';
import { toErrorResponse } from '../lib/api.ts';
import { useSessions } from '../lib/sessions.ts';
import { useCurrentProject } from './ProjectLayout.tsx';

const periods = [
  { value: '', label: 'Any time' },
  { value: '1', label: 'Last 24 hours' },
  { value: '7', label: 'Last 7 days' },
];

export function RecordingsPage() {
  const project = useCurrentProject();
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
    <Page>
      <PageTitle>Recordings</PageTitle>
      <div className="mt-5 flex flex-wrap items-end gap-3">
        <Select
          label="Recorded"
          value={days ?? ''}
          onChange={(event) => setDays(event.target.value ? Number(event.target.value) : null)}
          className="w-40"
        >
          {periods.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        <form role="search" onSubmit={submitSearch} className="flex max-w-lg grow items-end gap-3">
          <Field label="First page contains" name="search" type="search" placeholder="/cart" />
          <Button type="submit">Search</Button>
        </form>
      </div>

      <section aria-label="Recordings" className="mt-7">
        {query.isError && (
          <p role="alert" className="text-danger">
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
              <Link to={`/projects/${project.id}/settings`} className="font-medium underline">
                settings
              </Link>
              .
            </p>
          ))}
        {sessions && sessions.length > 0 && (
          <ul className="border-b border-line">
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
    </Page>
  );
}

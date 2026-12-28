import type { ErrorStatus, ErrorSummary } from '@bugreplay/shared';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { Button } from '../components/Button.tsx';
import { toErrorResponse } from '../lib/api.ts';
import { formatCount, statusLabels, useErrors } from '../lib/errors.ts';
import { formatDate } from '../lib/format-date.ts';
import { useCurrentProject } from './ProjectLayout.tsx';

type Filter = ErrorStatus | 'all';

function ErrorRow({ error, showStatus }: { error: ErrorSummary; showStatus: boolean }) {
  return (
    <li className="relative flex items-start justify-between gap-6 py-4 hover:bg-slate-50">
      <div className="min-w-0">
        {/* The link covers the whole row. */}
        <Link
          to={`/errors/${error.id}`}
          className="font-medium wrap-anywhere after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-blue-700"
        >
          {error.message || error.type}
        </Link>
        <p className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600">
          <span className="wrap-anywhere">{error.type}</span>
          <span>
            Last seen <time dateTime={error.lastSeenAt}>{formatDate(error.lastSeenAt)}</time>
          </span>
          {showStatus && <span>{statusLabels[error.status]}</span>}
        </p>
      </div>
      <span className="shrink-0 font-medium tabular-nums">
        {formatCount(error.count, 'time', 'times')}
      </span>
    </li>
  );
}

const emptyTexts: Record<Filter, string> = {
  open: 'No open errors.',
  resolved: 'No resolved errors.',
  ignored: 'No ignored errors.',
  all: 'No errors yet. Uncaught errors in new recordings appear here.',
};

export function ErrorsPage() {
  const project = useCurrentProject();
  const filterId = useId();
  const [filter, setFilter] = useState<Filter>('open');
  const query = useErrors(project.id, filter === 'all' ? null : filter);
  const errors = query.data?.pages.flatMap((page) => page.errors);

  return (
    <>
      <div className="mt-6">
        <label htmlFor={filterId} className="block text-sm font-medium">
          Show
        </label>
        <select
          id={filterId}
          value={filter}
          onChange={(event) => setFilter(event.target.value as Filter)}
          className="mt-1 h-10.5 rounded-md border border-slate-400 bg-white px-3 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-700"
        >
          {Object.entries(statusLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
          <option value="all">All</option>
        </select>
      </div>

      <section aria-label="Errors" className="mt-6">
        {query.isError && (
          <p role="alert" className="text-red-700">
            {toErrorResponse(query.error).error}
          </p>
        )}
        {query.isPending && <p role="status">Loading errors…</p>}
        {errors?.length === 0 && <p>{emptyTexts[filter]}</p>}
        {errors && errors.length > 0 && (
          <ul className="divide-y divide-slate-200 border-y border-slate-200">
            {errors.map((error) => (
              <ErrorRow key={error.id} error={error} showStatus={filter === 'all'} />
            ))}
          </ul>
        )}
        <div className="mt-5 flex gap-3">
          {query.hasNextPage && (
            <Button disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
              Show older errors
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

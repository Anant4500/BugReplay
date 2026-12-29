import type { ErrorStatus } from '@bugreplay/shared';
import { useState } from 'react';
import { Button } from '../components/Button.tsx';
import { ErrorRow } from '../components/ErrorRow.tsx';
import { Page, PageTitle } from '../components/Page.tsx';
import { Select } from '../components/Select.tsx';
import { toErrorResponse } from '../lib/api.ts';
import { statusLabels, useErrors } from '../lib/errors.ts';
import { useCurrentProject } from './ProjectLayout.tsx';

type Filter = ErrorStatus | 'all';

const emptyTexts: Record<Filter, string> = {
  open: 'No open errors.',
  resolved: 'No resolved errors.',
  ignored: 'No ignored errors.',
  all: 'No errors yet. Uncaught errors in new recordings appear here.',
};

export function ErrorsPage() {
  const project = useCurrentProject();
  const [filter, setFilter] = useState<Filter>('open');
  const query = useErrors(project.id, filter === 'all' ? null : filter);
  const errors = query.data?.pages.flatMap((page) => page.errors);

  return (
    <Page>
      <PageTitle>Errors</PageTitle>
      <Select
        label="Show"
        value={filter}
        onChange={(event) => setFilter(event.target.value as Filter)}
        className="mt-5 w-40"
      >
        {Object.entries(statusLabels).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
        <option value="all">All</option>
      </Select>

      <section aria-label="Errors" className="mt-7">
        {query.isError && (
          <p role="alert" className="text-danger">
            {toErrorResponse(query.error).error}
          </p>
        )}
        {query.isPending && <p role="status">Loading errors…</p>}
        {errors?.length === 0 && <p>{emptyTexts[filter]}</p>}
        {errors && errors.length > 0 && (
          <ul className="border-b border-line">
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
    </Page>
  );
}

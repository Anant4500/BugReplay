import type { ErrorDetail, ErrorStatus } from '@bugreplay/shared';
import { isAxiosError } from 'axios';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Button } from '../components/Button.tsx';
import { toErrorResponse } from '../lib/api.ts';
import { formatCount, statusLabels, useError, useSetErrorStatus } from '../lib/errors.ts';
import { formatDate } from '../lib/format-date.ts';

const actions: Record<ErrorStatus, { label: string; status: ErrorStatus }[]> = {
  open: [
    { label: 'Mark as resolved', status: 'resolved' },
    { label: 'Ignore', status: 'ignored' },
  ],
  resolved: [{ label: 'Open again', status: 'open' }],
  ignored: [{ label: 'Open again', status: 'open' }],
};

const explanations: Record<ErrorStatus, string> = {
  open: 'Mark it as resolved after fixing it. If it happens again, it opens by itself.',
  resolved: 'If it happens again, it opens by itself.',
  ignored: 'It is still counted, but it stays out of the list of open errors.',
};

function StatusSection({ error }: { error: ErrorDetail }) {
  const setStatus = useSetErrorStatus();
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string>();

  async function change(status: ErrorStatus) {
    setPending(true);
    setProblem(undefined);
    try {
      await setStatus(error.id, status);
    } catch (caught) {
      setProblem(toErrorResponse(caught).error);
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-label="Status" className="mt-6">
      <p role="status">
        <span className="font-medium">{statusLabels[error.status]}.</span>{' '}
        <span className="text-slate-600">{explanations[error.status]}</span>
      </p>
      <div className="mt-3 flex flex-wrap gap-3">
        {actions[error.status].map(({ label, status }) => (
          <Button key={status} disabled={pending} onClick={() => void change(status)}>
            {label}
          </Button>
        ))}
      </div>
      {problem && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {problem}
        </p>
      )}
    </section>
  );
}

function VisitsSection({ error }: { error: ErrorDetail }) {
  const { sessions, sessionCount } = error;
  return (
    <section aria-labelledby="visits" className="mt-10 border-t border-slate-200 pt-6">
      <h2 id="visits" className="text-lg font-semibold">
        Watch it happen
      </h2>
      <p className="mt-1 text-slate-600">
        {sessions.length === 0
          ? 'The recordings with this error were deleted.'
          : `It happened in ${formatCount(sessionCount, 'visit', 'visits')}.${
              sessionCount > sessions.length ? ` These are the latest ${sessions.length}.` : ''
            } The replay starts two seconds before the error.`}
      </p>
      {sessions.length > 0 && (
        <ul className="mt-4 divide-y divide-slate-200 border-y border-slate-200">
          {sessions.map(({ sessionId, startUrl, browser, occurredAt, receivedAt }) => (
            <li key={sessionId} className="relative py-3 hover:bg-slate-50">
              <Link
                to={`/recordings/${sessionId}?at=${Date.parse(occurredAt)}`}
                className="font-medium wrap-anywhere after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-blue-700"
              >
                {startUrl || 'Unknown page'}
              </Link>
              <p className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600">
                <time dateTime={receivedAt}>{formatDate(receivedAt)}</time>
                <span>{browser}</span>
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function ErrorPage() {
  const { id = '' } = useParams();
  const { data: error, error: problem } = useError(id);

  if (problem) {
    const missing = isAxiosError(problem) && problem.response?.status === 404;
    return (
      <>
        <h1 className="text-2xl font-semibold">
          {missing ? 'Error not found' : 'This error could not be loaded'}
        </h1>
        <p className="mt-2 text-slate-600">
          {missing
            ? 'It does not exist, or you do not have access to it.'
            : toErrorResponse(problem).error}
        </p>
        <Link to="/" className="mt-6 inline-block font-medium text-blue-700 underline">
          All projects
        </Link>
      </>
    );
  }
  if (!error) return <p role="status">Loading error…</p>;

  return (
    <>
      <Link
        to={`/projects/${error.projectId}/errors`}
        className="text-sm font-medium text-blue-700 underline"
      >
        All errors
      </Link>
      <p className="mt-3 text-sm font-medium wrap-anywhere text-red-700">{error.type}</p>
      <h1 className="text-xl font-semibold wrap-anywhere">{error.message || error.type}</h1>
      <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600">
        <span>{formatCount(error.count, 'time', 'times')}</span>
        <span>
          First seen <time dateTime={error.firstSeenAt}>{formatDate(error.firstSeenAt)}</time>
        </span>
        <span>
          Last seen <time dateTime={error.lastSeenAt}>{formatDate(error.lastSeenAt)}</time>
        </span>
      </p>
      <StatusSection error={error} />
      <VisitsSection error={error} />
      {error.stack && (
        <section aria-labelledby="stack" className="mt-10 border-t border-slate-200 pt-6">
          <h2 id="stack" className="text-lg font-semibold">
            Where in the code
          </h2>
          <pre
            tabIndex={0}
            aria-labelledby="stack"
            className="mt-4 overflow-x-auto rounded-md bg-slate-100 p-4 font-mono text-sm focus-visible:outline-2 focus-visible:outline-blue-700"
          >
            {error.stack}
          </pre>
        </section>
      )}
    </>
  );
}

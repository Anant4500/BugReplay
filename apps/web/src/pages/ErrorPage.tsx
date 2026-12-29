import type { ErrorDetail, ErrorStatus } from '@bugreplay/shared';
import { isAxiosError } from 'axios';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Button } from '../components/Button.tsx';
import { describeError } from '../components/ErrorRow.tsx';
import { Page, PageProblem } from '../components/Page.tsx';
import { useShellProject } from '../components/shell-project.ts';
import { toErrorResponse } from '../lib/api.ts';
import { formatCount, statusLabels, useError, useSetErrorStatus } from '../lib/errors.ts';
import { formatAgo, formatDate } from '../lib/format-date.ts';
import { shortUrl } from '../lib/format-url.ts';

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

const statusColors: Record<ErrorStatus, string> = {
  open: 'text-danger',
  resolved: 'text-good',
  ignored: '',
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
    <section aria-label="Status" className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
      <div className="flex flex-wrap gap-2">
        {actions[error.status].map(({ label, status }, index) => (
          <Button
            key={status}
            look={index === 0 ? 'primary' : 'secondary'}
            disabled={pending}
            onClick={() => void change(status)}
          >
            {label}
          </Button>
        ))}
      </div>
      <p role="status" className="min-w-0 grow basis-72">
        <span className={`font-semibold ${statusColors[error.status]}`}>
          {statusLabels[error.status]}.
        </span>{' '}
        <span className="text-soft">{explanations[error.status]}</span>
      </p>
      {problem && (
        <p role="alert" className="basis-full text-sm text-danger">
          {problem}
        </p>
      )}
    </section>
  );
}

function VisitsSection({ error }: { error: ErrorDetail }) {
  const { sessions, sessionCount } = error;
  return (
    <section aria-labelledby="visits" className="mt-10">
      <h2 id="visits" className="text-lg font-semibold">
        Watch it happen
      </h2>
      <p className="mt-0.5 mb-3 text-soft">
        {sessions.length === 0
          ? 'The recordings with this error were deleted.'
          : `Recorded in ${formatCount(sessionCount, 'visit', 'visits')}.${
              sessionCount > sessions.length ? ` These are the latest ${sessions.length}.` : ''
            } The replay starts two seconds before the error.`}
      </p>
      {sessions.length > 0 && (
        <ul className="border-b border-line">
          {sessions.map(({ sessionId, startUrl, browser, occurredAt, receivedAt }) => (
            <li
              key={sessionId}
              className="relative flex flex-wrap items-baseline gap-x-8 gap-y-1 border-t border-line py-3 hover:bg-sunk"
            >
              <Link
                to={`/recordings/${sessionId}?at=${Date.parse(occurredAt)}`}
                className="min-w-0 grow basis-60 font-semibold wrap-anywhere after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ink"
              >
                {shortUrl(startUrl)}
              </Link>
              <span className="w-40 text-soft">{browser}</span>
              <time dateTime={receivedAt} className="w-44 text-soft">
                {formatDate(receivedAt)}
              </time>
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
  useShellProject(error?.projectId);

  if (problem) {
    const missing = isAxiosError(problem) && problem.response?.status === 404;
    return (
      <PageProblem
        title={missing ? 'Error not found' : 'This error could not be loaded'}
        text={
          missing
            ? 'It does not exist, or you do not have access to it.'
            : toErrorResponse(problem).error
        }
      />
    );
  }
  if (!error) {
    return (
      <Page>
        <p role="status">Loading error…</p>
      </Page>
    );
  }

  return (
    <Page>
      <div className="max-w-5xl">
        <Link
          to={`/projects/${error.projectId}/errors`}
          className="text-sm text-soft hover:underline"
        >
          All errors
        </Link>
        <p className="mt-3 font-semibold wrap-anywhere text-danger">{describeError(error)}</p>
        <h1 className="mt-0.5 text-2xl font-semibold tracking-tight wrap-anywhere">
          {error.message || error.type}
        </h1>
        <p className="mt-2 flex flex-wrap gap-x-5 text-soft">
          <strong className="font-semibold text-ink">
            {formatCount(error.count, 'time', 'times')}
          </strong>
          <span>
            Last seen{' '}
            <time dateTime={error.lastSeenAt} title={formatDate(error.lastSeenAt)}>
              {formatAgo(error.lastSeenAt)}
            </time>
          </span>
          <span>
            First seen <time dateTime={error.firstSeenAt}>{formatDate(error.firstSeenAt)}</time>
          </span>
        </p>
        <StatusSection error={error} />
        {error.stack && (
          <section aria-labelledby="stack" className="mt-9">
            <h2 id="stack" className="text-lg font-semibold">
              Where in the code
            </h2>
            <pre
              tabIndex={0}
              aria-labelledby="stack"
              className="mt-3 overflow-x-auto rounded-lg border border-danger-line bg-danger-soft px-4 py-3.5 font-mono text-[13px]/6"
            >
              {error.stack}
            </pre>
          </section>
        )}
        <VisitsSection error={error} />
      </div>
    </Page>
  );
}

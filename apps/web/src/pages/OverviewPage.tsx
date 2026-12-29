import type { Overview } from '@bugreplay/shared';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { buttonClass } from '../components/Button.tsx';
import { describeError, ErrorRow } from '../components/ErrorRow.tsx';
import { Page } from '../components/Page.tsx';
import { RecordingRow } from '../components/RecordingRow.tsx';
import { toErrorResponse } from '../lib/api.ts';
import { formatCount, useErrors } from '../lib/errors.ts';
import { formatAgo } from '../lib/format-date.ts';
import { useOverview } from '../lib/overview.ts';
import { useSessions } from '../lib/sessions.ts';
import { useCurrentProject } from './ProjectLayout.tsx';

const dayFormat = new Intl.DateTimeFormat(undefined, {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'long',
});
const formatDay = (day: string) => dayFormat.format(new Date(day));

function Headline({ overview }: { overview: Overview }) {
  const { newErrors, openErrors, topNewError } = overview;
  if (topNewError) {
    return (
      <>
        <h1 className="text-3xl font-semibold tracking-tight text-balance">
          {newErrors === 1 ? 'One new error' : `${newErrors} new errors`} since yesterday
        </h1>
        <p className="mt-3 mb-5 text-base text-soft">
          {newErrors > 1 && 'Most often: '}
          {describeError(topNewError)}. It happened{' '}
          {formatCount(topNewError.count, 'time', 'times')}, the last time{' '}
          {formatAgo(topNewError.lastSeenAt)}.
        </p>
        <Link to={`/errors/${topNewError.id}`} className={buttonClass('primary')}>
          Look at the error
        </Link>
      </>
    );
  }
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight text-balance">
        No new errors since yesterday
      </h1>
      <p className="mt-3 text-base text-soft">
        {openErrors === 0
          ? 'There are no open errors either.'
          : `${formatCount(openErrors, 'older error is', 'older errors are')} still open.`}
      </p>
    </>
  );
}

function DayChart({ days }: { days: Overview['days'] }) {
  const most = Math.max(...days.map((day) => day.recordings), 1);
  const share = (count: number) => `${(count / most) * 100}%`;
  return (
    <figure>
      <figcaption className="mb-3 flex flex-wrap justify-between gap-x-5 text-sm text-soft">
        <span>Recordings per day</span>
        <span className="flex items-center gap-2">
          <span className="size-2.5 bg-danger" />
          With an error
        </span>
      </figcaption>
      <ol className="flex h-48 gap-1 sm:gap-2">
        {days.map(({ day, recordings, withError }, index) => (
          <li
            key={day}
            title={`${formatDay(day)}: ${formatCount(recordings, 'recording', 'recordings')}, ${withError} with an error`}
            className="flex min-w-0 grow basis-0 flex-col gap-1.5"
          >
            <span className="sr-only">
              {formatDay(day)}: {recordings}, {withError} with an error
            </span>
            <span
              aria-hidden="true"
              className="flex min-h-0 grow flex-col justify-end gap-0.5 border-b border-line"
            >
              <span
                className="min-h-0 bg-danger"
                // A single broken visit among thousands must still be visible.
                style={{ height: withError > 0 ? `max(3px, ${share(withError)})` : 0 }}
              />
              <span
                className={index === days.length - 1 ? 'bg-ink' : 'bg-bar'}
                style={{ height: share(recordings - withError) }}
              />
            </span>
            <span
              aria-hidden="true"
              className={`text-center text-[13px] text-soft tabular-nums ${index % 2 === 0 ? 'max-sm:invisible' : ''}`}
            >
              {Number(day.slice(-2))}
            </span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

function ListSection(props: { title: string; to: string; link: string; children: ReactNode }) {
  return (
    <section aria-label={props.title} className="mt-9">
      <div className="mb-2 flex items-baseline justify-between gap-4">
        <h2 className="text-lg font-semibold">{props.title}</h2>
        <Link to={props.to} className="text-sm underline">
          {props.link}
        </Link>
      </div>
      {props.children}
    </section>
  );
}

const steps = [
  ['Allow your website', 'Add its address in the settings. Only allowed websites can send.'],
  ['Add the code', 'Copy it from the settings and run it early on every page.'],
  ['Open your website', 'Click around for a few seconds. The visit appears here.'],
];

/** Before the first recording, the numbers would all be zero, so the way there is shown instead. */
function FirstSteps() {
  return (
    <Page narrow>
      <h1 className="text-3xl font-semibold tracking-tight">Waiting for the first visit</h1>
      <ol className="mt-6 border-b border-line">
        {steps.map(([title, text], index) => (
          <li key={title} className="flex gap-5 border-t border-line py-4">
            <span className="w-4 text-soft tabular-nums">{index + 1}</span>
            <span>
              <strong className="block font-semibold">{title}</strong>
              <span className="text-soft">{text}</span>
            </span>
          </li>
        ))}
      </ol>
      <Link to="settings" className={`mt-6 ${buttonClass('primary')}`}>
        Open the settings
      </Link>
    </Page>
  );
}

export function OverviewPage() {
  const project = useCurrentProject();
  const overview = useOverview(project.id);
  const sessions = useSessions(project.id, { days: null, search: '' });
  const errors = useErrors(project.id, 'open');
  const problem = overview.error ?? sessions.error;

  if (problem) {
    return (
      <Page>
        <p role="alert" className="text-danger">
          {toErrorResponse(problem).error}
        </p>
      </Page>
    );
  }
  if (!overview.data || !sessions.data) {
    return (
      <Page>
        <p role="status">Loading overview…</p>
      </Page>
    );
  }
  const latest = sessions.data.pages[0]?.sessions.slice(0, 5) ?? [];
  const openErrors = errors.data?.pages[0]?.errors.slice(0, 3) ?? [];
  if (latest.length === 0 && overview.data.openErrors === 0) return <FirstSteps />;

  return (
    <Page>
      <div className="grid items-end gap-x-14 gap-y-9 xl:grid-cols-[minmax(0,1fr)_minmax(0,2.4fr)]">
        <div>
          <Headline overview={overview.data} />
        </div>
        <DayChart days={overview.data.days} />
      </div>
      <ListSection title="Open errors" to="errors" link="All errors">
        {openErrors.length === 0 ? (
          <p className="border-t border-line pt-3 text-soft">Nothing is broken right now.</p>
        ) : (
          <ul>
            {openErrors.map((error) => (
              <ErrorRow key={error.id} error={error} />
            ))}
          </ul>
        )}
      </ListSection>
      <ListSection title="Latest recordings" to="recordings" link="All recordings">
        {latest.length === 0 ? (
          <p className="border-t border-line pt-3 text-soft">
            There are none from the last 14 days.
          </p>
        ) : (
          <ul>
            {latest.map((session) => (
              <RecordingRow key={session.id} session={session} />
            ))}
          </ul>
        )}
      </ListSection>
    </Page>
  );
}

import { MAX_STRIP_BARS, type SessionListItem } from '@bugreplay/shared';
import { Link } from 'react-router';
import { formatDate } from '../lib/format-date.ts';
import { shortUrl } from '../lib/format-url.ts';
import { formatLength } from '../lib/sessions.ts';
import { StripChart } from './StripChart.tsx';

/** One visit in a list. The strip shows where to look before anything is played. */
export function RecordingRow({ session }: { session: SessionListItem }) {
  const { id, startedAt, lastSeenAt, startUrl, browser, strip } = session;
  const errorCount = strip?.errors.length ?? 0;
  return (
    <li className="relative grid items-center gap-x-6 gap-y-2 border-t border-line py-3 hover:bg-sunk md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_5rem_9.5rem_11rem]">
      {/* The link covers the whole row. */}
      <Link
        to={`/recordings/${id}`}
        className="font-semibold wrap-anywhere after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ink"
      >
        {shortUrl(startUrl)}
        {errorCount > 0 && <span className="sr-only">, with an error</span>}
      </Link>
      {strip ? (
        <StripChart
          bars={strip.bars}
          errors={strip.errors}
          slots={MAX_STRIP_BARS}
          className={`h-7 ${errorCount > 0 ? 'text-ink' : 'text-bar'}`}
        />
      ) : (
        <span className="hidden md:block" />
      )}
      <span className="flex flex-wrap gap-x-5 text-soft md:contents">
        <span className="whitespace-nowrap text-ink tabular-nums">
          {formatLength(startedAt, lastSeenAt)}
        </span>
        <span>{browser}</span>
        <time dateTime={startedAt} className="whitespace-nowrap">
          {formatDate(startedAt)}
        </time>
      </span>
    </li>
  );
}

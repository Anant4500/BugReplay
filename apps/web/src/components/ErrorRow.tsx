import type { ErrorSummary } from '@bugreplay/shared';
import { Link } from 'react-router';
import { formatCount, isNewError, statusLabels } from '../lib/errors.ts';
import { formatAgo, formatDate } from '../lib/format-date.ts';

/** Such as "TypeError in checkout.js". */
export const describeError = ({ type, file }: Pick<ErrorSummary, 'type' | 'file'>) =>
  file ? `${type} in ${file}` : type;

interface ErrorRowProps {
  error: ErrorSummary;
  showStatus?: boolean;
}

export function ErrorRow({ error, showStatus = false }: ErrorRowProps) {
  const isNew = isNewError(error);
  return (
    <li className="relative flex flex-wrap items-center gap-x-8 gap-y-1 border-t border-line py-3 hover:bg-sunk">
      <div className="min-w-0 grow basis-80">
        {/* The link covers the whole row. */}
        <Link
          to={`/errors/${error.id}`}
          className="font-semibold wrap-anywhere after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ink"
        >
          {error.message || error.type}
        </Link>
        <p className="flex flex-wrap gap-x-4 text-sm text-soft">
          <span className="wrap-anywhere">{describeError(error)}</span>
          {showStatus && <span>{statusLabels[error.status]}</span>}
          {isNew && <span className="font-semibold text-danger">New</span>}
        </p>
      </div>
      <span className={`w-24 font-semibold tabular-nums ${isNew ? 'text-danger' : ''}`}>
        {formatCount(error.count, 'time', 'times')}
      </span>
      <time
        dateTime={error.lastSeenAt}
        title={formatDate(error.lastSeenAt)}
        className="w-32 text-soft"
      >
        {formatAgo(error.lastSeenAt)}
      </time>
    </li>
  );
}

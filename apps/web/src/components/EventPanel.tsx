import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { formatClock } from '../lib/format-clock.ts';
import { shortUrl } from '../lib/format-url.ts';
import type { ConsoleEntry, RequestEntry, VisitorEntry } from '../lib/recording.ts';
import { EventLine, eventRowClass } from './EventLine.tsx';

/** Enough for any real visit, and few enough to stay fast. */
const MAX_ROWS = 1000;

type Entry = ConsoleEntry | RequestEntry | VisitorEntry;

/** A map and not an object, because a made-up level could be "__proto__". */
const levelLabels = new Map([
  ['error', 'Console error'],
  ['warn', 'Console warning'],
]);

// Everything here comes from a stranger's page. React writes it as text, so tags inside a message
// are shown and never run.
function EntryLine({ entry }: { entry: Entry }) {
  const time = formatClock(entry.time);
  if (entry.kind === 'request') {
    const { method, url, status, ms, failed } = entry;
    const answer = status === 0 ? 'No answer' : `${status}${failed ? ' Failed' : ''}`;
    return (
      <EventLine
        time={time}
        icon="request"
        tone={failed ? 'danger' : 'normal'}
        title={`${method} ${shortUrl(url)}`}
        note={`${answer}, ${ms} ms`}
      />
    );
  }
  if (entry.kind === 'page' || entry.kind === 'click') {
    return <EventLine time={time} icon={entry.kind} title={entry.text} />;
  }
  const { kind, level, text, stack } = entry;
  if (kind === 'error') {
    // Chrome starts a stack with the message, which is already shown above it.
    const places = stack.startsWith(text) ? stack.slice(text.length).trimStart() : stack;
    const [type, ...message] = text.split(': ');
    return (
      <EventLine
        time={time}
        icon="error"
        tone="danger"
        title={
          <>
            <span className="block font-semibold text-danger">{type}</span> {message.join(': ')}
          </>
        }
        stack={places.replace(/^\s+/gm, '')}
      />
    );
  }
  return (
    <EventLine
      time={time}
      icon="message"
      tone={level === 'error' ? 'danger' : level === 'warn' ? 'warn' : 'normal'}
      title={text}
      note={levelLabels.get(level) ?? level}
    />
  );
}

interface TimedListProps {
  entries: Entry[];
  /** The last row that has already happened. */
  currentIndex: number;
  emptyText: string;
  onSelect: (timeMs: number) => void;
}

/** Rows with a time. Choosing one moves the player there. */
function TimedList({ entries, currentIndex, emptyText, onSelect }: TimedListProps) {
  const listRef = useRef<HTMLUListElement>(null);

  // Keeps the current row visible by moving only the list, never the whole page.
  useEffect(() => {
    const list = listRef.current;
    const row = list?.children[currentIndex] as HTMLElement | undefined;
    if (!list || !row || list.contains(document.activeElement)) return;
    const top = row.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + row.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = top - list.clientHeight / 2;
    }
  }, [currentIndex]);

  if (entries.length === 0) return <p className="p-4 text-soft">{emptyText}</p>;
  return (
    <>
      <ul ref={listRef} className="max-h-96 overflow-y-auto py-2 lg:max-h-[80vh]">
        {entries.slice(0, MAX_ROWS).map((entry, index) => (
          <li key={index}>
            {/* The dark edge shows where the player is. */}
            <button
              type="button"
              aria-current={index === currentIndex ? 'true' : undefined}
              onClick={() => onSelect(entry.time)}
              className={`block w-full text-left hover:bg-sunk focus-visible:-outline-offset-2 aria-[current=true]:shadow-[inset_3px_0_0_var(--color-ink)] ${eventRowClass(entry.kind === 'error')}`}
            >
              <EntryLine entry={entry} />
            </button>
          </li>
        ))}
      </ul>
      {entries.length > MAX_ROWS && (
        <p className="border-t border-line p-4 text-sm text-soft">
          Only the first {MAX_ROWS} of {entries.length} are shown.
        </p>
      )}
    </>
  );
}

const lastBefore = (items: { time: number }[], timeMs: number) =>
  items.findLastIndex((item) => item.time <= timeMs);

type Tab = 'all' | 'console' | 'network';

const emptyTexts: Record<Tab, string> = {
  all: 'Nothing was recorded.',
  console: 'No errors or warnings.',
  network: 'No requests.',
};

interface PanelViewProps {
  lists: Record<Tab, Entry[]>;
  allIndex: number;
  consoleIndex: number;
  networkIndex: number;
  onSelect: (timeMs: number) => void;
}

/** Drawn again only when another row becomes current, and not ten times a second. */
const PanelView = memo(function PanelView(props: PanelViewProps) {
  const { lists, allIndex, consoleIndex, networkIndex, onSelect } = props;
  const [shown, setShown] = useState<Tab>('all');
  const failed = lists.network.filter((entry) => entry.kind === 'request' && entry.failed).length;
  const tabs = [
    { id: 'all', label: 'Everything' },
    { id: 'console', label: `Console ${lists.console.length}` },
    {
      id: 'network',
      label: `Network ${lists.network.length}${failed ? `, ${failed} failed` : ''}`,
    },
  ] as const;

  return (
    <section aria-label="What happened" className="border-t border-line lg:border-t-0 lg:border-l">
      <div className="flex gap-5 border-b border-line px-4">
        {tabs.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={shown === id}
            onClick={() => setShown(id)}
            className="-mb-px min-h-12 border-b-2 border-transparent text-soft hover:text-ink focus-visible:-outline-offset-2 aria-pressed:border-ink aria-pressed:font-semibold aria-pressed:text-ink"
          >
            {label}
          </button>
        ))}
      </div>
      <TimedList
        key={shown}
        entries={lists[shown]}
        currentIndex={{ all: allIndex, console: consoleIndex, network: networkIndex }[shown]}
        emptyText={emptyTexts[shown]}
        onSelect={onSelect}
      />
    </section>
  );
});

interface EventPanelProps {
  visitor: VisitorEntry[];
  console: ConsoleEntry[];
  requests: RequestEntry[];
  timeMs: number;
  onSelect: (timeMs: number) => void;
}

export function EventPanel(props: EventPanelProps) {
  const { visitor, console: messages, requests, timeMs, onSelect } = props;
  const lists = useMemo(() => {
    // At the same moment, the action of the visitor comes first and its result after it.
    const all = [...visitor, ...messages, ...requests].sort((a, b) => a.time - b.time);
    return { all, console: messages, network: requests };
  }, [visitor, messages, requests]);
  return (
    <PanelView
      lists={lists}
      allIndex={lastBefore(lists.all, timeMs)}
      consoleIndex={lastBefore(messages, timeMs)}
      networkIndex={lastBefore(requests, timeMs)}
      onSelect={onSelect}
    />
  );
}

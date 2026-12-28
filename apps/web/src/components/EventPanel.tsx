import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import { formatClock } from '../lib/format-clock.ts';
import type { ConsoleEntry, RequestEntry } from '../lib/recording.ts';

/** Enough for any real visit, and few enough to stay fast. */
const MAX_ROWS = 1000;

interface TimedListProps<T> {
  items: T[];
  /** The last row that has already happened. */
  currentIndex: number;
  emptyText: string;
  onSelect: (timeMs: number) => void;
  render: (item: T) => ReactNode;
}

/** Rows with a time. Choosing one moves the player there. */
function TimedList<T extends { time: number }>(props: TimedListProps<T>) {
  const { items, currentIndex, emptyText, onSelect, render } = props;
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

  if (items.length === 0) return <p className="p-4 text-slate-600">{emptyText}</p>;
  return (
    <>
      <ul ref={listRef} className="max-h-96 overflow-y-auto lg:max-h-[65vh]">
        {items.slice(0, MAX_ROWS).map((item, index) => (
          <li key={index} className="border-b border-slate-200 last:border-b-0">
            <button
              type="button"
              aria-current={index === currentIndex ? 'true' : undefined}
              onClick={() => onSelect(item.time)}
              className="flex w-full gap-3 px-4 py-2.5 text-left text-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-700 aria-[current=true]:bg-blue-50"
            >
              <span className="shrink-0 text-slate-600 tabular-nums">{formatClock(item.time)}</span>
              <span className="min-w-0 grow">{render(item)}</span>
            </button>
          </li>
        ))}
      </ul>
      {items.length > MAX_ROWS && (
        <p className="border-t border-slate-200 p-4 text-sm text-slate-600">
          Only the first {MAX_ROWS} of {items.length} are shown.
        </p>
      )}
    </>
  );
}

const levelLabels: Record<string, string> = { error: 'Error', warn: 'Warning' };
const levelColors: Record<string, string> = { error: 'text-red-700', warn: 'text-amber-800' };

// Everything here comes from a stranger's page. React writes it as text, so tags inside a message
// are shown and never run.
function renderConsoleEntry({ level, text, stack }: ConsoleEntry) {
  // Chrome starts a stack with the message, which is already shown above it.
  const places = stack.startsWith(text) ? stack.slice(text.length).trimStart() : stack;
  return (
    <>
      <span className={`font-medium ${levelColors[level] ?? 'text-slate-600'}`}>
        {levelLabels[level] ?? level}
      </span>
      <span className="mt-0.5 block font-mono text-xs/5 wrap-anywhere whitespace-pre-wrap">
        {text}
      </span>
      {places && (
        <span className="mt-1 block max-h-24 overflow-y-auto font-mono text-xs/5 wrap-anywhere whitespace-pre-wrap text-slate-600">
          {places}
        </span>
      )}
    </>
  );
}

function renderRequest({ method, url, status, ms, failed }: RequestEntry) {
  return (
    <>
      <span className="flex flex-wrap justify-between gap-x-4">
        <span className={`font-medium ${failed ? 'text-red-700' : 'text-slate-600'}`}>
          {method} {status === 0 ? 'No answer' : status}
          {failed && status !== 0 && ' Failed'}
        </span>
        <span className="text-slate-600 tabular-nums">{ms} ms</span>
      </span>
      <span className="mt-0.5 block font-mono text-xs/5 wrap-anywhere">{url}</span>
    </>
  );
}

const lastBefore = (items: { time: number }[], timeMs: number) =>
  items.findLastIndex((item) => item.time <= timeMs);

interface PanelViewProps {
  console: ConsoleEntry[];
  requests: RequestEntry[];
  consoleIndex: number;
  requestIndex: number;
  onSelect: (timeMs: number) => void;
}

/** Drawn again only when another row becomes current, and not ten times a second. */
const PanelView = memo(function PanelView(props: PanelViewProps) {
  const { console: entries, requests, consoleIndex, requestIndex, onSelect } = props;
  const [shown, setShown] = useState<'console' | 'network'>('console');
  const failed = requests.filter((request) => request.failed).length;
  const tabs = [
    { id: 'console', label: `Console (${entries.length})` },
    { id: 'network', label: `Network (${requests.length}${failed ? `, ${failed} failed` : ''})` },
  ] as const;

  return (
    <section
      aria-label="Console and network"
      className="overflow-hidden rounded-md border border-slate-300"
    >
      <div className="flex border-b border-slate-300 bg-slate-50">
        {tabs.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={shown === id}
            onClick={() => setShown(id)}
            className="grow px-3 py-2.5 text-sm font-medium text-slate-600 hover:text-slate-900 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-700 aria-pressed:bg-white aria-pressed:text-slate-900"
          >
            {label}
          </button>
        ))}
      </div>
      {shown === 'console' ? (
        <TimedList
          items={entries}
          currentIndex={consoleIndex}
          emptyText="No errors or warnings."
          onSelect={onSelect}
          render={renderConsoleEntry}
        />
      ) : (
        <TimedList
          items={requests}
          currentIndex={requestIndex}
          emptyText="No requests."
          onSelect={onSelect}
          render={renderRequest}
        />
      )}
    </section>
  );
});

interface EventPanelProps {
  console: ConsoleEntry[];
  requests: RequestEntry[];
  timeMs: number;
  onSelect: (timeMs: number) => void;
}

export function EventPanel({ console: entries, requests, timeMs, onSelect }: EventPanelProps) {
  return (
    <PanelView
      console={entries}
      requests={requests}
      consoleIndex={lastBefore(entries, timeMs)}
      requestIndex={lastBefore(requests, timeMs)}
      onSelect={onSelect}
    />
  );
}

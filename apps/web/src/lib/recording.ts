import {
  isVisitorAction,
  type ErrorRecord,
  type IngestBatch,
  type RequestRecord,
} from '@bugreplay/shared';
import type { eventWithTime } from '@rrweb/types';
import { z } from 'zod';
import { pathOf } from './format-url.ts';
import { createPageText } from './page-text.ts';

const FULL_SNAPSHOT = 2;
const INCREMENTAL = 3;
const META = 4;
const PLUGIN = 6;
const SOURCE_RESIZE = 4;
const SOURCE_MUTATION = 0;
const SOURCE_MOUSE = 2;
const MOUSE_CLICK = 2;

/** The SDK ends a session after one hour. Anything much longer has wrong times. */
const MAX_DURATION_MS = 2 * 60 * 60_000;
const MAX_PAGE_SIZE = 10_000;
/** The console plugin also reports uncaught errors, a moment before or after we do. */
const SAME_ERROR_MS = 250;

export interface ConsoleEntry {
  kind: 'console' | 'error';
  /** Milliseconds from the start of the recording. */
  time: number;
  level: string;
  text: string;
  stack: string;
}

export type RequestEntry = RequestRecord & { kind: 'request'; time: number; failed: boolean };

/** A page that was opened, or a click. */
export type VisitorEntry = { time: number; text: string } & ({ kind: 'page' } | { kind: 'click' });

export interface Recording {
  /** Ready for the player: in order, and starting with a full copy of a page. Can be empty. */
  events: eventWithTime[];
  /** When the recording started, by the visitor's clock. */
  startMs: number;
  durationMs: number;
  visitor: VisitorEntry[];
  console: ConsoleEntry[];
  requests: RequestEntry[];
  /** Moments where a part of the recording is missing. */
  gaps: number[];
  /** Moments worth watching: actions of the visitor, new pages and errors. Sorted. */
  actionTimes: number[];
}

export interface NumberedBatch {
  seq: number;
  batch: IngestBatch;
}

const consolePayloadSchema = z.object({
  plugin: z.literal('rrweb/console@1'),
  payload: z.object({ level: z.string(), payload: z.array(z.string()) }),
});

/** The plugin writes every value as JSON. Texts are easier to read without their quotes. */
function readable(value: string): string {
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === 'string' ? parsed : value;
  } catch {
    return value;
  }
}

const isSize = (value: unknown) =>
  typeof value === 'number' && value >= 1 && value <= MAX_PAGE_SIZE;

/** Checks only what would break the player's layout. The rest is the player's own business. */
function hasUsableSize(event: eventWithTime): boolean {
  const type = event.type as number;
  const data = (event.data ?? {}) as { source?: number; width?: unknown; height?: unknown };
  if (type !== META && !(type === INCREMENTAL && data.source === SOURCE_RESIZE)) return true;
  return isSize(data.width) && isSize(data.height);
}

/**
 * Turns saved batches into something that can be played. The batches come from a public endpoint, so
 * any of them can be missing, late or made up.
 */
export function buildRecording(batches: NumberedBatch[]): Recording {
  const sorted = batches.toSorted((a, b) => a.seq - b.seq);
  const firstTime = sorted.flatMap(({ batch }) => batch.events)[0]?.timestamp;
  const start = firstTime ?? 0;
  const end = start + MAX_DURATION_MS;

  const events: eventWithTime[] = [];
  const consoleEntries: ConsoleEntry[] = [];
  const visitor: VisitorEntry[] = [];
  const pageText = createPageText();
  let openPage = '';
  const errors: ErrorRecord[] = [];
  const requests: RequestRecord[] = [];
  const gaps: number[] = [];

  let expectedSeq = 0;
  let lastTime = start;
  // Changes make sense only on top of the page they belong to. After a missing part, everything is
  // skipped until the next full copy.
  let hasPage = false;
  let pendingMeta: eventWithTime | null = null;

  for (const { seq, batch } of sorted) {
    if (seq !== expectedSeq) {
      gaps.push(lastTime);
      hasPage = false;
      pendingMeta = null;
    }
    expectedSeq = seq + 1;
    errors.push(...batch.errors);
    requests.push(...batch.network);

    for (const raw of batch.events) {
      if (raw.timestamp > end) continue;
      // A clock that jumps back must not reorder the changes.
      lastTime = Math.max(lastTime, raw.timestamp);
      const event = { ...raw, timestamp: lastTime } as unknown as eventWithTime;
      const type = raw.type;

      if (type === PLUGIN) {
        const message = consolePayloadSchema.safeParse(raw.data);
        if (message.success) {
          const { level, payload } = message.data.payload;
          consoleEntries.push({
            kind: 'console',
            time: lastTime - start,
            level,
            text: payload.map(readable).join(' '),
            stack: '',
          });
        }
        continue;
      }
      if (!hasUsableSize(event)) continue;
      if (type === META) {
        const href = (raw.data as { href?: unknown } | null)?.href;
        // Long visits repeat it with every full copy of the same page.
        if (typeof href === 'string' && href !== openPage) {
          openPage = href;
          visitor.push({ kind: 'page', time: lastTime - start, text: `Opened ${pathOf(href)}` });
        }
        // The size and address of the page that follows.
        if (hasPage) events.push(event);
        else pendingMeta = event;
        continue;
      }
      if (type === FULL_SNAPSHOT) pageText.load((raw.data as { node?: unknown } | null)?.node);
      if (type === INCREMENTAL && hasPage) {
        const data = (raw.data ?? {}) as { source?: unknown; type?: unknown; id?: unknown };
        if (data.source === SOURCE_MUTATION) pageText.change(data);
        if (data.source === SOURCE_MOUSE && data.type === MOUSE_CLICK) {
          const text = pageText.describeClick(data.id);
          visitor.push({ kind: 'click', time: lastTime - start, text });
        }
      }
      if (type === FULL_SNAPSHOT && !hasPage && pendingMeta) {
        events.push(pendingMeta, event);
        hasPage = true;
        pendingMeta = null;
        continue;
      }
      if (hasPage) events.push(event);
    }
  }

  const durationMs = lastTime - start;
  const isAction = (event: eventWithTime) =>
    (event.type as number) === FULL_SNAPSHOT || isVisitorAction(event);
  const timeOf = (at: number) => Math.min(Math.max(at - start, 0), durationMs);

  const errorEntries = errors.map((error): ConsoleEntry => ({
    kind: 'error',
    time: timeOf(error.at),
    level: 'error',
    text: `${error.type}: ${error.message}`,
    stack: error.stack,
  }));
  // Grouped by moment, so that thousands of errors do not have to be compared with each other.
  const messagesAt = new Map<number, string[]>();
  for (const { message, at } of errors) {
    const moment = Math.floor(timeOf(at) / SAME_ERROR_MS);
    const messages = messagesAt.get(moment) ?? [];
    if (message !== '' && messages.length < 50) messagesAt.set(moment, [...messages, message]);
  }
  const isRepeat = ({ level, time, text }: ConsoleEntry) => {
    const moment = Math.floor(time / SAME_ERROR_MS);
    return (
      level === 'error' &&
      [moment - 1, moment, moment + 1].some((near) =>
        messagesAt.get(near)?.some((message) => text.includes(message)),
      )
    );
  };

  return {
    // The player starts counting at its first event, so that must be the start of the recording.
    events: events[0] ? [{ ...events[0], timestamp: start }, ...events.slice(1)] : [],
    startMs: start,
    durationMs,
    visitor,
    console: [...consoleEntries.filter((entry) => !isRepeat(entry)), ...errorEntries].sort(
      (a, b) => a.time - b.time,
    ),
    requests: requests
      .map((request) => ({
        ...request,
        kind: 'request' as const,
        time: timeOf(request.at),
        failed: request.status === 0 || request.status >= 400,
      }))
      .sort((a, b) => a.time - b.time),
    gaps: gaps.map((time) => time - start),
    actionTimes: [
      ...events.filter(isAction).map((event) => event.timestamp - start),
      ...errorEntries.map((entry) => entry.time),
    ].sort((a, b) => a - b),
  };
}

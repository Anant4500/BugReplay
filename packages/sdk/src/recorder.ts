import {
  MAX_BATCH_BYTES,
  MAX_ERRORS_PER_BATCH,
  MAX_EVENTS_PER_BATCH,
  MAX_REQUESTS_PER_BATCH,
  MAX_URL_LENGTH,
} from '@bugreplay/shared/ingest-limits';
import type { ErrorRecord, IngestBatch, RequestRecord } from '@bugreplay/shared';
import { record } from '@rrweb/record';
import { getRecordConsolePlugin } from '@rrweb/rrweb-plugin-console-record';
import type { eventWithTime } from '@rrweb/types';
import { captureErrors } from './capture-errors.ts';
import { captureNetwork } from './capture-network.ts';
import { cleanEvent } from './clean-event.ts';
import { cleanUrl, maskInput } from './masking.ts';
import type { ResolvedOptions } from './options.ts';
import { safely } from './safe.ts';
import { openSession } from './session.ts';
import { createTransport } from './transport.ts';

const SEND_EVERY_MS = 5000;
/** Longer than this, a visitor would not wait. */
const FLUSH_TIMEOUT_MS = 8000;
/** A busy page sends earlier, so that little is lost if the page closes. */
const SEND_AT_BYTES = 256 * 1024;
/** A fresh copy of the page every few minutes limits the damage from a lost batch. */
const FULL_SNAPSHOT_EVERY_MS = 4 * 60_000;
/** Leaves room for the parts of a batch around its events. */
const MAX_EVENT_BYTES = MAX_BATCH_BYTES - 1024 * 1024;

/** After this many refused batches without an accepted copy of the page, recording is pointless. */
const MAX_REFUSALS = 2;

const FULL_SNAPSHOT = 2;
const INCREMENTAL = 3;
/** rrweb's numbers for mouse, scroll, typing, touch, media, drag and selection. */
const VISITOR_SOURCES = new Set([1, 2, 3, 5, 6, 7, 12, 14]);

const encoder = new TextEncoder();
const encode = (text: string) => encoder.encode(text);

function isVisitorAction(event: eventWithTime): boolean {
  const { source } = event.data as { source?: number };
  return (event.type as number) === INCREMENTAL && VISITOR_SOURCES.has(source ?? -1);
}

export interface Recorder {
  getSessionId: () => string;
  flush: () => Promise<boolean>;
  stop: () => void;
}

export function startRecorder(options: ResolvedOptions): Recorder {
  const session = openSession(options.projectKey);
  const cleanups: (() => void)[] = [];
  let stopped = false;
  /** True after events were dropped. Recording continues from a new full snapshot. */
  let paused = false;

  let refusals = 0;

  let events: { json: string; bytes: number; isSnapshot: boolean }[] = [];
  let eventBytes = 0;
  let errors: ErrorRecord[] = [];
  let requests: RequestRecord[] = [];

  const transport = createTransport({
    endpoint: options.endpoint,
    projectKey: options.projectKey,
    fetch: window.fetch.bind(window),
    onSaved: (hasSnapshot) => {
      if (hasSnapshot) refusals = 0;
      if (paused && !transport.isFull()) resumeWithSnapshot();
    },
    onRefused: () => {
      // A new copy fills the hole. If the page itself is what the server refuses, for example
      // because it is too large, sending it again would go on forever.
      refusals += 1;
      if (refusals >= MAX_REFUSALS) stop();
      else resumeWithSnapshot();
    },
    onStop: stop,
  });

  function resumeWithSnapshot() {
    if (stopped) return;
    paused = false;
    safely(() => record.takeFullSnapshot(true));
  }

  /** Takes waiting events up to a size and builds one batch, or null if nothing fits. */
  function takeBatch(maxEventBytes: number): Parameters<typeof transport.add> | null {
    let count = 0;
    let bytes = 0;
    while (
      count < MAX_EVENTS_PER_BATCH &&
      events[count] &&
      bytes + events[count]!.bytes <= maxEventBytes
    ) {
      bytes += events[count]!.bytes + 1;
      count += 1;
    }
    if (count === 0 && errors.length === 0 && requests.length === 0) return null;

    const taken = events.slice(0, count);
    events = events.slice(count);
    eventBytes = events.reduce((sum, event) => sum + event.bytes, 0);

    const rest: Omit<IngestBatch, 'events'> = {
      sessionId: session.getId(),
      seq: session.takeSeq(),
      url: cleanUrl(location.href, document.baseURI).slice(0, MAX_URL_LENGTH),
      errors,
      network: requests,
    };
    errors = [];
    requests = [];
    // The events are already JSON, so they are joined and not converted a second time.
    const list = taken.map((event) => event.json).join(',');
    const raw = encode(`${JSON.stringify(rest).slice(0, -1)},"events":[${list}]}`);
    return [raw, taken.some((event) => event.isSnapshot)];
  }

  function flush() {
    if (stopped) return;
    let batch = takeBatch(MAX_EVENT_BYTES);
    while (batch) {
      transport.add(...batch);
      batch = events.length > 0 ? takeBatch(MAX_EVENT_BYTES) : null;
    }
  }

  function flushBeforeClose() {
    if (stopped) return;
    const left = transport.sendWaitingBeforeClose();
    const extras = encode(JSON.stringify([errors, requests])).length + MAX_URL_LENGTH * 3;
    const batch = left > extras ? takeBatch(left - extras) : null;
    if (batch) transport.addBeforeClose(...batch);
    // Too big to outlive the page. It still arrives if the page was only hidden.
    flush();
  }

  function restart() {
    flush();
    session.restart();
    resumeWithSnapshot();
  }

  function onEvent(event: eventWithTime) {
    if (stopped) return;
    const isSnapshot = (event.type as number) === FULL_SNAPSHOT;
    const decision = session.check(isVisitorAction(event));
    if (decision === 'ignore') return;
    if (decision === 'restart') {
      // The new snapshot already contains the result of this event.
      restart();
      return;
    }
    if (paused || transport.isFull()) {
      paused = true;
      return;
    }

    const clean = cleanEvent(event, {
      maskAllInputs: options.maskAllInputs,
      getNode: (id) => record.mirror.getNode(id),
      base: document.baseURI,
    });
    const json = JSON.stringify(clean);
    const bytes = encode(json).length;
    if (bytes > MAX_EVENT_BYTES) {
      if (!isSnapshot) return;
      console.warn('[BugReplay] This page is too large to record.');
      stop();
      return;
    }
    events.push({ json, bytes, isSnapshot });
    eventBytes += bytes;
    // Nothing can be replayed without the snapshot, so it never waits.
    if (isSnapshot || eventBytes >= SEND_AT_BYTES) flush();
  }

  function stop() {
    if (stopped) return;
    flushBeforeClose();
    stopped = true;
    cleanups.forEach((cleanup) => safely(cleanup));
    session.release();
  }

  function listen(target: EventTarget, type: string, handler: (event: Event) => void) {
    const safeHandler = (event: Event) => safely(() => handler(event));
    target.addEventListener(type, safeHandler);
    cleanups.push(() => target.removeEventListener(type, safeHandler));
  }

  try {
    cleanups.push(
      captureErrors((error) => {
        if (!paused && errors.length < MAX_ERRORS_PER_BATCH) errors.push(error);
      }),
      captureNetwork((request) => {
        if (!paused && requests.length < MAX_REQUESTS_PER_BATCH) requests.push(request);
      }),
    );

    const stopRecording = record<eventWithTime>({
      emit: (event) => void safely(() => onEvent(event)),
      recordAfter: 'DOMContentLoaded',
      checkoutEveryNms: FULL_SNAPSHOT_EVERY_MS,
      blockSelector: options.blockSelector,
      maskAllInputs: options.maskAllInputs,
      maskInputFn: maskInput,
      // Text typed into these is part of the page, so rrweb does not treat it as input.
      ...(options.maskAllInputs && {
        maskTextSelector: 'textarea, [contenteditable]:not([contenteditable="false"])',
        maskTextFn: maskInput,
      }),
      slimDOMOptions: 'all',
      sampling: { mousemove: 50, scroll: 150, media: 800, input: 'last' },
      plugins: [
        getRecordConsolePlugin({
          level: options.consoleLevels,
          stringifyOptions: { stringLengthLimit: 1000, numOfKeysLimit: 50, depthOfLimit: 4 },
        }),
      ],
      // rrweb's own problems stay hidden. A DOMException comes from the website's own call, such as
      // insertRule with bad CSS, and the website must still receive it.
      errorHandler: (error) => !(error instanceof DOMException),
    });
    if (stopRecording) cleanups.push(stopRecording);

    const timer = setInterval(() => safely(flush), SEND_EVERY_MS);
    cleanups.push(() => clearInterval(timer));

    listen(document, 'visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushBeforeClose();
    });
    listen(window, 'pagehide', () => {
      flushBeforeClose();
      session.release();
    });
    listen(window, 'pageshow', (event) => {
      // Only when the browser brings back a page it had kept in memory.
      if (!(event as PageTransitionEvent).persisted) return;
      session.reopen();
      resumeWithSnapshot();
    });
  } catch (error) {
    stop();
    throw error;
  }

  return {
    getSessionId: session.getId,
    flush() {
      flush();
      return transport.waitUntilEmpty(FLUSH_TIMEOUT_MS);
    },
    stop,
  };
}

import { randomUUID } from 'node:crypto';
import type { IngestBatch } from '@bugreplay/shared';
import { expect, test } from 'vitest';
import { buildRecording, type NumberedBatch } from './recording.ts';

const START = 1_766_000_000_000;
type Event = IngestBatch['events'][number];

const event = (type: number, at: number, data: object = {}): Event => ({
  type,
  timestamp: START + at,
  data,
});
const meta = (at: number) => event(4, at, { href: 'https://shop.test/', width: 800, height: 600 });
const snapshot = (at: number) => event(2, at, { node: {} });
const change = (at: number) => event(3, at, { source: 0 });
const log = (at: number, level: string, ...payload: unknown[]) =>
  event(6, at, {
    plugin: 'rrweb/console@1',
    payload: { level, trace: [], payload: payload.map((value) => JSON.stringify(value)) },
  });

const batch = (seq: number, events: Event[], rest: Partial<IngestBatch> = {}): NumberedBatch => ({
  seq,
  batch: {
    sessionId: randomUUID(),
    seq,
    url: 'https://shop.test/',
    events,
    errors: [],
    network: [],
    ...rest,
  },
});
const played = (batches: NumberedBatch[]) =>
  buildRecording(batches).events.map(({ type, timestamp }) => [type, timestamp - START]);

test('T16: parts that arrive out of order are played in order', () => {
  const parts = [
    batch(2, [change(300)]),
    batch(0, [meta(0), snapshot(10)]),
    batch(1, [change(100), change(200)]),
  ];
  expect(played(parts)).toEqual([
    [4, 0],
    [2, 10],
    [3, 100],
    [3, 200],
    [3, 300],
  ]);
  expect(buildRecording(parts)).toMatchObject({ durationMs: 300, gaps: [] });
});

test('after a missing part, playing continues at the next full copy of the page', () => {
  const recording = [
    batch(0, [meta(0), snapshot(0), change(100)]),
    // Part 1 is missing, so these changes would be applied to the wrong page.
    batch(2, [change(300), change(400)]),
    batch(3, [change(500), meta(600), snapshot(600), change(700)]),
  ];
  expect(played(recording)).toEqual([
    [4, 0],
    [2, 0],
    [3, 100],
    [4, 600],
    [2, 600],
    [3, 700],
  ]);
  expect(buildRecording(recording).gaps).toEqual([100]);
});

test('a missing beginning starts the video at the first full copy', () => {
  const { events, gaps, durationMs } = buildRecording([
    batch(1, [change(0), change(50)]),
    batch(2, [meta(100), snapshot(100), change(200)]),
  ]);
  expect(events.map(({ type }) => type)).toEqual([4, 2, 3]);
  // The player's clock and the panels' clock start at the same moment.
  expect(events[0]!.timestamp).toBe(START);
  expect([gaps, durationMs]).toEqual([[0], 200]);
});

test('a visit with several pages keeps all of them', () => {
  const types = played([
    batch(0, [meta(0), snapshot(0), change(100)]),
    batch(1, [meta(5000), snapshot(5000), change(5100)]),
  ]).map(([type]) => type);
  expect(types).toEqual([4, 2, 3, 4, 2, 3]);
});

test('a clock that jumps back does not reorder the changes', () => {
  expect(
    played([batch(0, [meta(0), snapshot(0), change(500), change(-9000), change(600)])]),
  ).toEqual([
    [4, 0],
    [2, 0],
    [3, 500],
    [3, 500],
    [3, 600],
  ]);
});

test('made-up times and sizes cannot break the player', () => {
  const day = 24 * 60 * 60_000;
  const recording = buildRecording([
    batch(0, [
      event(4, 0, { width: 1e9, height: -5 }),
      meta(1),
      snapshot(1),
      event(3, 2, { source: 4, width: 'x', height: 600 }),
      change(3),
      change(day),
    ]),
  ]);
  expect(recording.events.map(({ type }) => type)).toEqual([4, 2, 3]);
  expect(recording.durationMs).toBe(3);
});

test('a recording without any page is empty but keeps its messages', () => {
  const recording = buildRecording([batch(4, [change(0), log(10, 'warn', 'low stock')])]);
  expect(recording.events).toEqual([]);
  expect(recording.console).toHaveLength(1);
  expect(buildRecording([])).toEqual({
    events: [],
    startMs: 0,
    durationMs: 0,
    visitor: [],
    console: [],
    requests: [],
    gaps: [],
    actionTimes: [],
  });
});

test('messages and errors are one readable list, and nothing is listed twice', () => {
  const { console } = buildRecording([
    batch(
      0,
      [
        meta(0),
        snapshot(0),
        log(100, 'warn', 'low stock', { item: 7 }),
        // The console plugin reports the same uncaught error in its own way.
        log(205, 'error', 'Uncaught TypeError: x is undefined'),
        log(900, 'error', 'x is undefined, printed by the website much later'),
      ],
      {
        errors: [
          { type: 'TypeError', message: 'x is undefined', stack: 'at pay', at: START + 200 },
        ],
      },
    ),
  ]);
  expect(console).toEqual([
    { kind: 'console', time: 100, level: 'warn', text: 'low stock {"item":7}', stack: '' },
    {
      kind: 'error',
      time: 200,
      level: 'error',
      text: 'TypeError: x is undefined',
      stack: 'at pay',
    },
    expect.objectContaining({ time: 900 }),
  ]);
});

test('strange console data is ignored', () => {
  const { console } = buildRecording([
    batch(0, [
      event(6, 0, { plugin: 'other', payload: {} }),
      event(6, 0, { plugin: 'rrweb/console@1', payload: { level: 'log', payload: [{ a: 1 }] } }),
      { type: 6, timestamp: START, data: null },
    ]),
  ]);
  expect(console).toEqual([]);
});

test('requests are sorted, and their times stay inside the recording', () => {
  const request = (at: number, status: number) => ({
    method: 'GET',
    url: 'https://shop.test/api',
    status,
    ms: 5,
    at: START + at,
  });
  const { requests } = buildRecording([
    batch(0, [meta(0), snapshot(0), change(1000)], {
      network: [request(99_999, 0), request(500, 404), request(-50, 200)],
    }),
  ]);
  expect(requests.map(({ time, failed }) => [time, failed])).toEqual([
    [0, false],
    [500, true],
    [1000, true],
  ]);
});

test('lists opened pages once each, and clicks with the name of the button', () => {
  const page = (id: number) => ({
    node: {
      id: 1,
      childNodes: [{ id, tagName: 'button', childNodes: [{ id: 9, textContent: 'Pay' }] }],
    },
  });
  const click = (at: number, id: number) => event(3, at, { source: 2, type: 2, id });
  const open = (at: number, href: string) => event(4, at, { href, width: 800, height: 600 });
  const { visitor } = buildRecording([
    batch(0, [open(0, 'https://shop.test/cart'), event(2, 0, page(5)), click(1000, 9)]),
    // The same page again, as in every long visit.
    batch(1, [open(2000, 'https://shop.test/cart'), event(2, 2000, page(6)), click(2500, 6)]),
    batch(2, [open(3000, 'https://shop.test/done')]),
  ]);
  expect(visitor).toEqual([
    { kind: 'page', time: 0, text: 'Opened /cart' },
    { kind: 'click', time: 1000, text: 'Clicked “Pay”' },
    { kind: 'click', time: 2500, text: 'Clicked “Pay”' },
    { kind: 'page', time: 3000, text: 'Opened /done' },
  ]);
});

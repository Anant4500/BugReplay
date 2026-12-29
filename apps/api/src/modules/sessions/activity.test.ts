import { expect, test } from 'vitest';
import { buildStrip, measureActivity } from './activity.ts';

const START = Date.UTC(2026, 11, 30, 10);
const click = (ms: number) => ({ type: 3, timestamp: START + ms, data: { source: 2, type: 2 } });
const change = (ms: number) => ({ type: 3, timestamp: START + ms, data: { source: 0 } });
const at = (ms: number) => new Date(START + ms);

test('counts what the visitor did in each second, not what the page did', () => {
  const events = [{ type: 2, timestamp: START, data: {} }, click(100), click(900), change(950)];
  expect(measureActivity([...events, click(3200)])).toEqual({
    startedAt: at(0),
    activity: [2, 0, 0, 1],
  });
});

test('strange times and values are harmless', () => {
  expect(measureActivity([])).toEqual({ startedAt: null, activity: [] });
  expect(measureActivity([click(Number.MAX_SAFE_INTEGER - START)]).startedAt).toBeNull();
  const wild = measureActivity([
    click(5000),
    click(0),
    click(10 ** 10),
    { type: 3, timestamp: 1, data: null },
  ]);
  expect(wild.activity).toEqual([1]);
  const busy = measureActivity(Array.from({ length: 5000 }, () => click(0)));
  expect(busy.activity).toEqual([1000]);
});

test('joins the parts of a visit in the order of their time, with quiet seconds between them', () => {
  const strip = buildStrip(
    [
      { startedAt: at(6000), activity: [4] },
      { startedAt: at(0), activity: [1, 0] },
    ],
    [at(6200), at(6300)],
  );
  expect(strip).toEqual({ bars: [50, 0, 0, 0, 0, 0, 100], errors: [6] });
});

test('a long visit still has 60 bars, and an error at the very end is on the last one', () => {
  const parts = Array.from({ length: 720 }, (_, i) => ({
    startedAt: at(i * 5000),
    activity: [1, 1, 1, 1, 1],
  }));
  const strip = buildStrip(parts, [at(3_600_000), at(-5000)])!;
  expect(strip.bars).toEqual(Array(60).fill(100));
  expect(strip.errors).toEqual([0, 59]);
});

test('a visit with one wrong clock keeps its form', () => {
  const strip = buildStrip(
    [
      { startedAt: at(0), activity: [1, 1] },
      { startedAt: at(10 ** 11), activity: [1] },
    ],
    [],
  );
  expect(strip?.bars).toEqual([100, 100]);
});

test('older recordings, which were never measured, have no strip', () => {
  expect(buildStrip([{ startedAt: null, activity: [] }], [at(0)])).toBeNull();
  expect(buildStrip([], [])).toBeNull();
});

import { toHeights } from '@bugreplay/shared';
import { useMemo, type KeyboardEvent } from 'react';
import { formatClock } from '../lib/format-clock.ts';
import { StripChart } from './StripChart.tsx';

const BARS = 96;
/** How far the arrow keys move, as in video players. */
const ARROW_KEY_MS = 1000;
/** Steps between the times under the strip. The first one that gives few enough is used. */
const TICK_SECONDS = [1, 2, 5, 10, 30, 60, 300, 600];
const MAX_TICKS = 6;

/** The height of each bar, from the moments when the visitor did something. */
export function countBars(times: number[], durationMs: number, count = BARS): number[] {
  const counts = Array<number>(count).fill(0);
  for (const time of times) {
    const position = durationMs > 0 ? time / durationMs : 0;
    counts[Math.min(Math.floor(position * count), count - 1)]! += 1;
  }
  return toHeights(counts);
}

function findTicks(durationMs: number): number[] {
  const seconds = durationMs / 1000;
  const step = TICK_SECONDS.find((size) => seconds / size <= MAX_TICKS) ?? seconds / MAX_TICKS;
  const ticks: number[] = [];
  // The last one would touch the end time.
  for (let tick = step; tick < seconds - step * 0.6; tick += step) ticks.push(tick * 1000);
  return ticks;
}

export interface TimelineError {
  time: number;
  /** Such as "TypeError". */
  type: string;
}

interface TimelineProps {
  timeMs: number;
  durationMs: number;
  actionTimes: number[];
  errors: TimelineError[];
  gapTimes: number[];
  onSeek: (timeMs: number) => void;
}

/** The strip of a visit as a slider. */
export function Timeline(props: TimelineProps) {
  const { timeMs, durationMs, actionTimes, errors, gapTimes, onSeek } = props;
  const bars = useMemo(() => countBars(actionTimes, durationMs), [actionTimes, durationMs]);
  const ticks = useMemo(() => findTicks(durationMs), [durationMs]);
  const percent = (time: number) => (durationMs > 0 ? (time / durationMs) * 100 : 0);
  const now = percent(timeMs);
  const first = errors[0];

  function moveByArrowKey(event: KeyboardEvent) {
    const direction = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    if (!direction) return;
    event.preventDefault();
    onSeek(timeMs + direction * ARROW_KEY_MS);
  }

  return (
    <div>
      <div className="relative h-7 text-sm font-semibold text-danger">
        {first && (
          <span
            className="absolute whitespace-nowrap"
            // Moves to its left near the end, so that it never leaves the strip.
            style={{
              left: `${percent(first.time)}%`,
              transform: `translateX(-${percent(first.time)}%)`,
            }}
          >
            {errors.length === 1
              ? `${first.type} at ${formatClock(first.time)}`
              : `${errors.length} errors, the first at ${formatClock(first.time)}`}
          </span>
        )}
      </div>
      <div className="relative h-14">
        <input
          type="range"
          aria-label="Position"
          aria-valuetext={`${formatClock(timeMs)} of ${formatClock(durationMs)}`}
          min={0}
          max={durationMs}
          // Whole milliseconds, like the values. The browser would round a value between two steps, and
          // React would take that for the user moving the slider.
          step={1}
          value={Math.round(timeMs)}
          onKeyDown={moveByArrowKey}
          onChange={(event) => onSeek(Number(event.target.value))}
          // Invisible above the strip. It is wider by its own handle, so a click hits the right moment.
          className="peer absolute inset-y-0 -left-2 z-10 h-full w-[calc(100%+16px)] opacity-0"
        />
        <div className="pointer-events-none absolute inset-0 rounded-sm peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-ink">
          <StripChart bars={bars} className="absolute inset-0 h-full text-bar" />
          <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - now}% 0 0)` }}>
            <StripChart bars={bars} className="h-full text-ink" />
          </div>
          {/* The list beside the player says the same, so these are only for the eye. */}
          {gapTimes.map((time, index) => (
            <span
              key={`gap-${index}`}
              className="absolute inset-y-0 w-1.5 -translate-x-1/2 border-x border-dashed border-field bg-page"
              style={{ left: `${percent(time)}%` }}
            />
          ))}
          {errors.map(({ time }, index) => (
            <span
              key={`error-${index}`}
              data-testid="error-mark"
              className="absolute inset-y-0 w-1 -translate-x-1/2 bg-danger"
              style={{ left: `${percent(time)}%` }}
            />
          ))}
          <span
            className="absolute -inset-y-1 w-0.5 -translate-x-1/2 bg-ink"
            style={{ left: `${now}%` }}
          />
        </div>
      </div>
      <div aria-hidden="true" className="relative mt-1.5 h-5 text-[13px] text-soft tabular-nums">
        <span className="absolute left-0">0:00</span>
        {ticks.map((time) => (
          <span
            key={time}
            className="absolute -translate-x-1/2"
            style={{ left: `${percent(time)}%` }}
          >
            {formatClock(time)}
          </span>
        ))}
        <span className="absolute right-0">{formatClock(durationMs)}</span>
      </div>
    </div>
  );
}

import { useId, type KeyboardEvent } from 'react';
import { formatClock } from '../lib/format-clock.ts';
import type { PlayerState } from '../lib/use-replayer.ts';
import { Button } from './Button.tsx';

const SPEEDS = [1, 2, 4, 8];
/** How far the arrow keys move, as in video players. */
const ARROW_KEY_MS = 1000;

interface PlayerControlsProps {
  state: PlayerState;
  durationMs: number;
  /** Moments to mark on the timeline. */
  errorTimes: number[];
  gapTimes: number[];
  speed: number;
  skipQuietParts: boolean;
  onToggle: () => void;
  onSeek: (timeMs: number) => void;
  onSpeed: (speed: number) => void;
  onSkipQuietParts: (skip: boolean) => void;
}

/** The middle of the slider's handle moves from 8 px to 8 px before the end. */
const markPosition = (timeMs: number, durationMs: number) =>
  `calc(8px + (100% - 16px) * ${durationMs > 0 ? timeMs / durationMs : 0})`;

export function PlayerControls(props: PlayerControlsProps) {
  const { state, durationMs, errorTimes, gapTimes, speed, skipQuietParts } = props;
  const { onToggle, onSeek, onSpeed, onSkipQuietParts } = props;
  const speedId = useId();
  const { timeMs, isPlaying, skipped } = state;

  function moveByArrowKey(event: KeyboardEvent) {
    const direction = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    if (!direction) return;
    event.preventDefault();
    onSeek(timeMs + direction * ARROW_KEY_MS);
  }

  const label = isPlaying ? 'Pause' : timeMs >= durationMs && durationMs > 0 ? 'Replay' : 'Play';

  return (
    <div className="mt-3">
      <div className="relative">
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
          className="block h-5 w-full accent-blue-700 focus-visible:outline-2 focus-visible:outline-blue-700"
        />
        {/* The console panel lists the same errors, so the marks are only for the eye. */}
        <div aria-hidden="true" className="pointer-events-none relative h-2">
          {gapTimes.map((time, index) => (
            <span
              key={`gap-${index}`}
              className="absolute h-2 w-1 -translate-x-1/2 bg-slate-400"
              style={{ left: markPosition(time, durationMs) }}
            />
          ))}
          {errorTimes.map((time, index) => (
            <span
              key={`error-${index}`}
              data-testid="error-mark"
              className="absolute h-2 w-1 -translate-x-1/2 bg-red-700"
              style={{ left: markPosition(time, durationMs) }}
            />
          ))}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-3">
        <Button look="primary" onClick={onToggle} className="w-20">
          {label}
        </Button>
        <span className="text-sm tabular-nums">
          {formatClock(timeMs)} / {formatClock(durationMs)}
        </span>
        <span className="flex items-center gap-2 text-sm">
          <label htmlFor={speedId}>Speed</label>
          <select
            id={speedId}
            value={speed}
            onChange={(event) => onSpeed(Number(event.target.value))}
            className="rounded-md border border-slate-400 bg-white px-2 py-1.5 focus-visible:outline-2 focus-visible:outline-blue-700"
          >
            {SPEEDS.map((value) => (
              <option key={value} value={value}>
                {value}×
              </option>
            ))}
          </select>
        </span>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={skipQuietParts}
            onChange={(event) => onSkipQuietParts(event.target.checked)}
            className="size-4 accent-blue-700"
          />
          Skip quiet parts
        </label>
        {skipped && timeMs < skipped.untilMs && (
          <span className="text-sm text-slate-600">Skipped {formatClock(skipped.ms)}</span>
        )}
      </div>
    </div>
  );
}

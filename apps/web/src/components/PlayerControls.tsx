import { useId, type ReactNode } from 'react';
import { formatClock } from '../lib/format-clock.ts';
import type { PlayerState } from '../lib/use-replayer.ts';

const SPEEDS = [1, 2, 4, 8];

const icons = {
  Play: 'M3 1.5v13l11-6.5z',
  Pause: 'M2.5 1.5h4v13h-4zM9.5 1.5h4v13h-4z',
  Replay: 'M8 2.6V0L3.6 3.7 8 7.4V4.7a4.3 4.3 0 1 1-4.3 4.3H1.6A6.4 6.4 0 1 0 8 2.6z',
};

interface PlayerControlsProps {
  state: PlayerState;
  durationMs: number;
  speed: number;
  skipQuietParts: boolean;
  onToggle: () => void;
  onSpeed: (speed: number) => void;
  onSkipQuietParts: (skip: boolean) => void;
  /** More buttons at the end of the row. */
  children: ReactNode;
}

export function PlayerControls(props: PlayerControlsProps) {
  const { state, durationMs, speed, skipQuietParts, children } = props;
  const { onToggle, onSpeed, onSkipQuietParts } = props;
  const speedId = useId();
  const { timeMs, isPlaying, skipped } = state;
  const label = isPlaying ? 'Pause' : timeMs >= durationMs && durationMs > 0 ? 'Replay' : 'Play';

  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3">
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={onToggle}
        className="grid size-11 shrink-0 place-items-center rounded-lg bg-action text-on-action hover:bg-action-hover"
      >
        <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 fill-current">
          <path d={icons[label]} />
        </svg>
      </button>
      <span className="text-base tabular-nums">
        <strong className="font-semibold">{formatClock(timeMs)}</strong>{' '}
        <span className="text-soft">of {formatClock(durationMs)}</span>
      </span>
      <span className="flex items-center gap-2">
        <label htmlFor={speedId} className="text-soft">
          Speed
        </label>
        <select
          id={speedId}
          value={speed}
          onChange={(event) => onSpeed(Number(event.target.value))}
          className="h-9 rounded-[7px] border border-field bg-panel px-2"
        >
          {SPEEDS.map((value) => (
            <option key={value} value={value}>
              {value}×
            </option>
          ))}
        </select>
      </span>
      <label className="flex items-center gap-2 text-soft">
        <input
          type="checkbox"
          checked={skipQuietParts}
          onChange={(event) => onSkipQuietParts(event.target.checked)}
          className="size-4 accent-ink"
        />
        Skip quiet parts
      </label>
      {skipped && timeMs < skipped.untilMs && <span>Skipped {formatClock(skipped.ms)}</span>}
      <span className="flex flex-wrap items-center gap-3 sm:ml-auto">{children}</span>
    </div>
  );
}

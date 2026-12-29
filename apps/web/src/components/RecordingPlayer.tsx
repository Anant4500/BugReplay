import type { SessionSummary } from '@bugreplay/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { formatDate } from '../lib/format-date.ts';
import { shortUrl } from '../lib/format-url.ts';
import { loadRecording, type GetChunks, type LoadedRecording } from '../lib/load-recording.ts';
import { formatLength } from '../lib/sessions.ts';
import { useReplayer } from '../lib/use-replayer.ts';
import { CopyButton } from './CopyButton.tsx';
import { EventPanel } from './EventPanel.tsx';
import { PlayerControls } from './PlayerControls.tsx';
import { PlayerStage } from './PlayerStage.tsx';
import { Timeline } from './Timeline.tsx';

/** Shown before an error, to see what led to it. */
const LEAD_UP_MS = 2000;
/** More marks would only cover each other. */
const MAX_MARKS = 200;

/**
 * Where to start. Links contain "t", the seconds since the start, or "at", the time of an error by the
 * visitor's clock. Anything else starts at the beginning.
 */
function readStart(params: URLSearchParams, recordingStartMs: number): number {
  const at = Number(params.get('at') ?? NaN);
  const start = Number.isNaN(at)
    ? Number(params.get('t') ?? 0) * 1000
    : at - recordingStartMs - LEAD_UP_MS;
  return Number.isFinite(start) && start > 0 ? start : 0;
}

interface PlayerProps {
  recording: LoadedRecording;
  /** The address that opens the recording at this second. */
  linkTo: (seconds: number) => string;
}

function Player({ recording, linkTo }: PlayerProps) {
  const [params] = useSearchParams();
  const rootRef = useRef<HTMLDivElement>(null);
  const [speed, setSpeed] = useState(1);
  const [skipQuietParts, setSkipQuietParts] = useState(true);
  const { state, seek, toggle } = useReplayer(recording, rootRef, {
    speed,
    skipQuietParts,
    startMs: readStart(params, recording.startMs),
  });
  const { durationMs, gaps } = recording;
  const hasVideo = recording.events.length >= 2;
  const errors = useMemo(
    () =>
      recording.console
        .filter((entry) => entry.kind === 'error')
        .slice(0, MAX_MARKS)
        .map(({ time, text }) => ({ time, type: text.split(':')[0]!.slice(0, 40) })),
    [recording.console],
  );

  return (
    <div className="grid border-t border-line lg:grid-cols-[minmax(0,1fr)_22rem]">
      <section aria-label="Player" className="min-w-0 px-4 py-5 sm:px-7">
        {hasVideo ? (
          <PlayerStage rootRef={rootRef} size={state.size} />
        ) : (
          <p className="rounded-lg border border-line bg-sunk p-6">
            The page itself was not recorded, so there is nothing to play. This happens when the
            first part of a short visit did not arrive.
          </p>
        )}
        {state.hasProblem && (
          <p role="alert" className="mt-3 text-danger">
            This recording is damaged and cannot be played completely.
          </p>
        )}
        {hasVideo && (
          <div className="mt-3">
            <Timeline
              timeMs={state.timeMs}
              durationMs={durationMs}
              actionTimes={recording.actionTimes}
              errors={errors}
              gapTimes={gaps.slice(0, MAX_MARKS)}
              onSeek={seek}
            />
            <PlayerControls
              state={state}
              durationMs={durationMs}
              speed={speed}
              skipQuietParts={skipQuietParts}
              onToggle={toggle}
              onSpeed={setSpeed}
              onSkipQuietParts={setSkipQuietParts}
            >
              <CopyButton
                label="Copy link to this moment"
                text={linkTo(Math.floor(state.timeMs / 1000))}
              />
            </PlayerControls>
          </div>
        )}
        {gaps.length > 0 && (
          <p className="mt-4 text-sm text-soft">
            {gaps.length === 1 ? 'One part is' : `${gaps.length} parts are`} missing, shown as gaps
            with a dashed edge. The replay continues at the next full copy of the page.
          </p>
        )}
        {recording.isCutOff && (
          <p className="mt-4 text-sm text-soft">
            This recording is very large, so only its first part was loaded.
          </p>
        )}
      </section>
      <EventPanel
        visitor={recording.visitor}
        console={recording.console}
        requests={recording.requests}
        timeMs={state.timeMs}
        onSelect={seek}
      />
    </div>
  );
}

interface RecordingHeaderProps {
  details: Omit<SessionSummary, 'id'>;
  /** Shown above the address. */
  back?: ReactNode;
  /** More about the recording, after its date. */
  note?: ReactNode;
  children?: ReactNode;
}

export function RecordingHeader({ details, back, note, children }: RecordingHeaderProps) {
  const { startUrl, startedAt, lastSeenAt, browser } = details;
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-7 gap-y-3 px-4 py-5 sm:px-7">
      <div className="min-w-0">
        {back}
        <h1 className="mt-1 text-2xl font-semibold tracking-tight wrap-anywhere">
          {shortUrl(startUrl)}
        </h1>
        <p className="mt-0.5 flex flex-wrap gap-x-4 text-soft">
          <time dateTime={startedAt}>{formatDate(startedAt)}</time>
          <span>{formatLength(startedAt, lastSeenAt)}</span>
          <span>{browser}</span>
          {note}
        </p>
      </div>
      {children}
    </div>
  );
}

interface RecordingPlayerProps {
  queryKey: string[];
  getChunks: GetChunks;
  linkTo: (seconds: number) => string;
}

/** Downloads a recording and plays it. */
export function RecordingPlayer({ queryKey, getChunks, linkTo }: RecordingPlayerProps) {
  const [done, setDone] = useState(0);
  const recording = useQuery({
    queryKey,
    queryFn: ({ signal }) => loadRecording(getChunks, { signal, onProgress: setDone }),
    // It can be very large, so it is neither compared, loaded again nor kept after leaving.
    structuralSharing: false,
    staleTime: Infinity,
    gcTime: 0,
  });

  if (recording.isPending) {
    return (
      <p role="status" className="border-t border-line px-4 py-6 sm:px-7">
        Downloading… {done > 0 && `${done} parts ready`}
      </p>
    );
  }
  if (recording.isError) {
    return (
      <p role="alert" className="border-t border-line px-4 py-6 text-danger sm:px-7">
        The recording could not be downloaded. Reload the page to try again.
      </p>
    );
  }
  return <Player recording={recording.data} linkTo={linkTo} />;
}

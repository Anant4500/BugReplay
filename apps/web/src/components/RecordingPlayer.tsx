import type { SessionSummary } from '@bugreplay/shared';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { formatDate } from '../lib/format-date.ts';
import { loadRecording, type GetChunks, type LoadedRecording } from '../lib/load-recording.ts';
import { formatLength } from '../lib/sessions.ts';
import { useReplayer } from '../lib/use-replayer.ts';
import { CopyButton } from './CopyButton.tsx';
import { EventPanel } from './EventPanel.tsx';
import { PlayerControls } from './PlayerControls.tsx';
import { PlayerStage } from './PlayerStage.tsx';

/** Shown before an error, to see what led to it. */
const LEAD_UP_MS = 2000;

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

  return (
    <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
      <section aria-label="Player" className="min-w-0">
        {hasVideo ? (
          <PlayerStage rootRef={rootRef} size={state.size} />
        ) : (
          <p className="rounded-md border border-slate-300 bg-slate-100 p-6">
            The page itself was not recorded, so there is nothing to play. This happens when the
            first part of a short visit did not arrive.
          </p>
        )}
        {state.hasProblem && (
          <p role="alert" className="mt-3 text-red-700">
            This recording is damaged and cannot be played completely.
          </p>
        )}
        {hasVideo && (
          <PlayerControls
            state={state}
            durationMs={durationMs}
            errorTimes={recording.console
              .filter((entry) => entry.kind === 'error')
              .slice(0, 200)
              .map((entry) => entry.time)}
            gapTimes={gaps.slice(0, 200)}
            speed={speed}
            skipQuietParts={skipQuietParts}
            onToggle={toggle}
            onSeek={seek}
            onSpeed={setSpeed}
            onSkipQuietParts={setSkipQuietParts}
          />
        )}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <CopyButton
            label="Copy link to this moment"
            text={linkTo(Math.floor(state.timeMs / 1000))}
          />
        </div>
        {gaps.length > 0 && (
          <p className="mt-4 text-sm text-slate-600">
            {gaps.length === 1 ? 'One part is' : `${gaps.length} parts are`} missing, marked in
            grey. The replay continues at the next full copy of the page.
          </p>
        )}
        {recording.isCutOff && (
          <p className="mt-4 text-sm text-slate-600">
            This recording is very large, so only its first part was loaded.
          </p>
        )}
      </section>
      <EventPanel
        console={recording.console}
        requests={recording.requests}
        timeMs={state.timeMs}
        onSelect={seek}
      />
    </div>
  );
}

export function RecordingHeader({ details }: { details: Omit<SessionSummary, 'id'> }) {
  const { startUrl, startedAt, lastSeenAt, browser } = details;
  return (
    <>
      <h1 className="mt-3 text-xl font-semibold wrap-anywhere">{startUrl || 'Unknown page'}</h1>
      <p className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600">
        <time dateTime={startedAt}>{formatDate(startedAt)}</time>
        <span>{formatLength(startedAt, lastSeenAt)}</span>
        <span>{browser}</span>
      </p>
    </>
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
      <p role="status" className="mt-6">
        Downloading… {done > 0 && `${done} parts ready`}
      </p>
    );
  }
  if (recording.isError) {
    return (
      <p role="alert" className="mt-6 text-red-700">
        The recording could not be downloaded. Reload the page to try again.
      </p>
    );
  }
  return <Player recording={recording.data} linkTo={linkTo} />;
}

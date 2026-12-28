import { Replayer } from '@rrweb/replay';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { findJump } from './quiet-parts.ts';
import type { Recording } from './recording.ts';

const UPDATE_EVERY_MS = 100;

/**
 * The time to give to the engine for a moment of the recording. It is never before the first full copy
 * of a page, because the engine would keep showing whatever it showed last. One millisecond is added,
 * because an event exactly at the given time is not applied yet.
 */
function toEngineTime(timeMs: number, { events, durationMs }: Recording): number {
  const firstPage = events[0] && events[1] ? events[1].timestamp - events[0].timestamp : 0;
  return Math.max(Math.min(timeMs, durationMs), firstPage) + 1;
}

/** The opposite of toEngineTime: the moment that the engine shows now. */
const currentTime = (replayer: Replayer, { durationMs }: Recording) =>
  Math.min(Math.max(replayer.getCurrentTime() - 1, 0), durationMs);

export interface PageSize {
  width: number;
  height: number;
}

export interface PlayerState {
  timeMs: number;
  isPlaying: boolean;
  /** Set for a moment after a quiet part was skipped: how much, and until when to say so. */
  skipped: { ms: number; untilMs: number } | null;
  /** The size of the recorded page, or null before the first page is shown. */
  size: PageSize | null;
  hasProblem: boolean;
}

export interface PlayerOptions {
  speed: number;
  skipQuietParts: boolean;
  startMs: number;
}

const initialState: PlayerState = {
  timeMs: 0,
  isPlaying: false,
  skipped: null,
  size: null,
  hasProblem: false,
};

/**
 * Connects rrweb's replay engine with React. The engine builds the page inside `rootRef`, in an iframe
 * that cannot run scripts.
 */
export function useReplayer(
  recording: Recording,
  rootRef: RefObject<HTMLDivElement | null>,
  { speed, skipQuietParts, startMs }: PlayerOptions,
) {
  const { events, durationMs, actionTimes } = recording;
  const replayerRef = useRef<Replayer | null>(null);
  const [state, setState] = useState(initialState);
  const startRef = useRef(startMs);
  /** The time that is shown. The engine's own clock can stop slightly before or after the end. */
  const timeRef = useRef(0);
  const skipRef = useRef(skipQuietParts);

  const update = useCallback((changes: Partial<PlayerState>) => {
    if (changes.timeMs !== undefined) timeRef.current = changes.timeMs;
    setState((old) => ({ ...old, ...changes }));
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || events.length < 2) return;

    let frame = 0;
    let lastUpdate = 0;
    try {
      const replayer = new Replayer(events, {
        root,
        mouseTail: false,
        triggerFocus: false,
        showWarning: false,
        // Recordings come from strangers. Their problems must not fill the console.
        logger: { log: () => {}, warn: () => {} },
      });
      replayerRef.current = replayer;
      replayer.iframe.title = 'Recorded page';

      const tick = (now: number) => {
        if (now - lastUpdate >= UPDATE_EVERY_MS) {
          lastUpdate = now;
          const timeMs = currentTime(replayer, recording);
          // Our own skipping instead of the engine's, which does nothing when playing starts in the
          // middle of a quiet part.
          const jump = skipRef.current ? findJump(actionTimes, timeMs, durationMs) : null;
          if (jump === null) {
            update({ timeMs });
          } else {
            update({ timeMs: jump, skipped: { ms: jump - timeMs, untilMs: jump + 2000 } });
            replayer.play(toEngineTime(jump, recording));
            return;
          }
        }
        frame = requestAnimationFrame(tick);
      };
      replayer.on('resize', (size) => update({ size: size as PageSize }));
      replayer.on('start', () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(tick);
        update({ isPlaying: true });
      });
      replayer.on('pause', () => {
        cancelAnimationFrame(frame);
        update({ isPlaying: false, timeMs: currentTime(replayer, recording) });
      });
      replayer.on('finish', () => {
        cancelAnimationFrame(frame);
        update({ isPlaying: false, timeMs: durationMs });
      });
      replayer.pause(toEngineTime(startRef.current, recording));
    } catch {
      // Made-up data can fail anywhere inside the engine. The panels still work.
      queueMicrotask(() => update({ hasProblem: true }));
    }

    return () => {
      cancelAnimationFrame(frame);
      try {
        replayerRef.current?.destroy();
      } catch {
        // Nothing is left to clean up.
      }
      replayerRef.current = null;
      root.replaceChildren();
    };
  }, [recording, events, durationMs, actionTimes, rootRef, update]);

  useEffect(() => {
    replayerRef.current?.setConfig({ speed });
  }, [speed, events]);

  useEffect(() => {
    skipRef.current = skipQuietParts;
  }, [skipQuietParts]);

  /** Runs a command of the engine and shows a message if it fails. */
  const run = useCallback(
    (command: (replayer: Replayer) => void) => {
      const replayer = replayerRef.current;
      if (!replayer) return;
      try {
        command(replayer);
      } catch {
        update({ hasProblem: true });
      }
    },
    [update],
  );

  const seek = useCallback(
    (timeMs: number) => {
      run((replayer) => {
        const target = toEngineTime(timeMs, recording);
        if (replayer.isPlaying()) replayer.play(target);
        else replayer.pause(target);
        update({ timeMs: Math.min(Math.max(timeMs, 0), durationMs), skipped: null });
      });
    },
    [run, update, durationMs, recording],
  );

  const toggle = useCallback(() => {
    run((replayer) => {
      if (replayer.isPlaying()) {
        replayer.pause();
        return;
      }
      replayer.play(toEngineTime(timeRef.current >= durationMs ? 0 : timeRef.current, recording));
    });
  }, [run, durationMs, recording]);

  return { state, seek, toggle };
}

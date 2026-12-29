import type { eventWithTime } from '@rrweb/types';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { Recording } from './recording.ts';
import { useReplayer } from './use-replayer.ts';

/** Stands in for rrweb's engine, so a test can stop its clock at an exact value. */
const engine = vi.hoisted(() => ({
  handlers: new Map<string, () => void>(),
  clock: 0,
  playing: false,
  played: [] as number[],
}));
vi.mock('@rrweb/replay', () => ({
  Replayer: class {
    iframe = { title: '' };
    on = (name: string, handler: () => void) => void engine.handlers.set(name, handler);
    getCurrentTime = () => engine.clock;
    isPlaying = () => engine.playing;
    setConfig = () => {};
    destroy = () => {};
    pause = () => {};
    play = (time: number) => {
      engine.playing = true;
      engine.played.push(time);
    };
  },
}));
afterEach(cleanup);

const DURATION = 60_100;
const event = (type: number, at: number) =>
  ({ type, timestamp: 1000 + at, data: {} }) as unknown as eventWithTime;
const recording: Recording = {
  events: [event(4, 0), event(2, 0), event(3, DURATION)],
  startMs: 1000,
  durationMs: DURATION,
  visitor: [],
  console: [],
  requests: [],
  gaps: [],
  actionTimes: [],
};

test('"Replay" starts again even if the engine stopped a moment too early or too late', () => {
  const rootRef = { current: document.createElement('div') };
  const options = { speed: 1, skipQuietParts: false, startMs: 0 };
  const { result } = renderHook(() => useReplayer(recording, rootRef, options));

  // 60,100.30 was really measured. Only a very slow test could wait for it to happen by chance.
  for (const clock of [DURATION - 0.5, DURATION + 0.3, DURATION + 20]) {
    engine.clock = clock;
    engine.playing = false;
    act(() => engine.handlers.get('finish')!());
    expect(result.current.state.timeMs).toBe(DURATION);
    act(() => result.current.toggle());
    expect(engine.played.at(-1)).toBe(1);
  }
});

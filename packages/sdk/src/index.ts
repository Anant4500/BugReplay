import { resolveOptions, type InitOptions } from './options.ts';
import { startRecorder, type Recorder } from './recorder.ts';
import { safely } from './safe.ts';

export type { ConsoleLevel, InitOptions } from './options.ts';

export interface BugReplay {
  /** The id of the current recording, or null if nothing is recorded. */
  getSessionId: () => string | null;
  /**
   * Sends everything that is waiting. Resolves to true when the server has it, and to false if that did
   * not work within a few seconds or nothing is recorded. It never rejects.
   */
  flush: () => Promise<boolean>;
  /** Stops recording and gives the browser's functions back. */
  stop: () => void;
}

let recorder: Recorder | null = null;

const handle: BugReplay = {
  getSessionId: () => recorder?.getSessionId() ?? null,
  flush: async () => {
    try {
      return (await recorder?.flush()) ?? false;
    } catch {
      return false;
    }
  },
  stop: () => {
    safely(() => recorder?.stop());
    recorder = null;
  },
};

/** Everything the privacy rules and the session need. Without it, nothing is recorded. */
function isSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof URL.parse === 'function' &&
    typeof crypto.randomUUID === 'function' &&
    typeof AbortSignal.timeout === 'function'
  );
}

/**
 * Starts recording this page. Call it once, as early as possible, and only after the visitor agreed
 * where the law requires that. It never throws: a problem is reported as a console warning.
 */
export function init(options: InitOptions): BugReplay {
  try {
    if (!recorder && isSupported()) recorder = startRecorder(resolveOptions(options));
  } catch (error) {
    console.warn('[BugReplay] Recording did not start.', error);
  }
  return handle;
}

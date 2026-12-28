import { MAX_CHUNKS_PER_SESSION } from '@bugreplay/shared/ingest-limits';

/** After this long without the visitor doing anything, recording pauses. */
export const IDLE_MS = 30 * 60_000;
/** Very long sessions are slow to replay, so a new one starts. */
export const MAX_SESSION_MS = 60 * 60_000;
/** Leaves a few numbers for the batches that are sent while the session ends. */
const LAST_SEQ = MAX_CHUNKS_PER_SESSION - 50;

interface SessionState {
  id: string;
  /** The number of the next batch. */
  seq: number;
  startedAt: number;
  activeAt: number;
  /** True while a page uses this session. A duplicated tab copies it, and so finds it true. */
  inUse: boolean;
}

export type Session = ReturnType<typeof openSession>;

const isOver = (state: SessionState, now: number) =>
  now - state.activeAt >= IDLE_MS ||
  now - state.startedAt >= MAX_SESSION_MS ||
  state.seq >= LAST_SEQ;

function isSessionState(value: unknown): value is SessionState {
  if (typeof value !== 'object' || value === null) return false;
  const { id, seq, startedAt, activeAt, inUse } = value as Record<string, unknown>;
  return (
    typeof id === 'string' &&
    Number.isSafeInteger(seq) &&
    typeof startedAt === 'number' &&
    typeof activeAt === 'number' &&
    typeof inUse === 'boolean'
  );
}

/**
 * One visit in one tab. It lives in sessionStorage, which belongs to the tab and survives reloads, so
 * the batch numbers continue after a reload.
 */
export function openSession(projectKey: string) {
  const storageKey = `bugreplay:${projectKey}`;

  function read(): SessionState | null {
    try {
      const value: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null');
      return isSessionState(value) ? value : null;
    } catch {
      return null;
    }
  }

  function save() {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // Storage can be full or blocked. The session then lasts until the next page load.
    }
  }

  function create(now: number): SessionState {
    return { id: crypto.randomUUID(), seq: 0, startedAt: now, activeAt: now, inUse: true };
  }

  /** Continues the tab's session, unless it is over or another page is using it. */
  function resume(): SessionState {
    const now = Date.now();
    const saved = read();
    if (!saved || saved.inUse || isOver(saved, now)) return create(now);
    return { ...saved, activeAt: now, inUse: true };
  }

  let state = resume();
  save();

  return {
    getId: () => state.id,

    /** Saved before the batch is sent, so a reload can never use the same number again. */
    takeSeq(): number {
      const { seq } = state;
      state.seq += 1;
      save();
      return seq;
    },

    /** What to do with an event: record it, ignore it while nobody is there, or start again. */
    check(isVisitorAction: boolean): 'record' | 'ignore' | 'restart' {
      const now = Date.now();
      if (now - state.activeAt >= IDLE_MS) return isVisitorAction ? 'restart' : 'ignore';
      if (now - state.startedAt >= MAX_SESSION_MS || state.seq >= LAST_SEQ) return 'restart';
      if (isVisitorAction) state.activeAt = now;
      return 'record';
    },

    restart() {
      state = create(Date.now());
      save();
    },

    /** The page is closing, so the next page in this tab may continue the session. */
    release() {
      state.inUse = false;
      save();
    },

    /** The page came back through the Back button. Another page may have used the session since. */
    reopen() {
      state = resume();
      save();
    },
  };
}

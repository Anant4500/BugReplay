import type { BugReplay } from 'bugreplay-sdk';
import { useSyncExternalStore } from 'react';
import { config } from './config.ts';

const STORAGE_KEY = 'harbour-visit';

interface Visit {
  /** The visitor's answer. Null means that they were not asked yet. */
  mayRecord: boolean | null;
  /** When the latest bug happened. */
  bugAt: number | null;
}

let visit: Visit = readVisit();
let bugReplay: BugReplay | null = null;
const listeners = new Set<() => void>();

/** Kept for this tab only, so it survives going from page to page. */
function readVisit(): Visit {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Visit>;
    return { mayRecord: saved.mayRecord ?? null, bugAt: saved.bugAt ?? null };
  } catch {
    return { mayRecord: null, bugAt: null };
  }
}

function change(changes: Partial<Visit>): void {
  visit = { ...visit, ...changes };
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(visit));
  } catch {
    // Storage can be blocked. The visitor is then asked again on the next page.
  }
  listeners.forEach((listener) => listener());
}

/** The SDK is not even downloaded before the visitor agreed. */
async function record(): Promise<void> {
  if (!config.projectKey || !config.apiUrl) return;
  try {
    const { init } = await import('bugreplay-sdk');
    bugReplay = init({
      projectKey: config.projectKey,
      endpoint: `${config.apiUrl}/ingest/v1/batch`,
    });
  } catch {
    // The shop must work without it.
  }
}

/** Called once per page, before anything can break. */
export async function startVisit(): Promise<void> {
  window.addEventListener('error', reportBug);
  if (visit.mayRecord) await record();
}

export function answer(mayRecord: boolean): void {
  // A bug from before the recording cannot be replayed.
  change({ mayRecord, bugAt: null });
  if (mayRecord) void record();
}

/** The visitor ran into one of the bugs. */
export function reportBug(): void {
  change({ bugAt: Date.now() });
}

export function dismissBug(): void {
  change({ bugAt: null });
}

/** Opens the visitor's own replay in the dashboard, or returns false if it could not be sent. */
export async function watchReplay(): Promise<boolean> {
  const sessionId = bugReplay?.getSessionId();
  if (!sessionId || !(await bugReplay?.flush())) return false;
  // The id stands after the "#", because whoever knows it can watch this visit. Browsers never send
  // that part to a server.
  const at = visit.bugAt ? `?at=${visit.bugAt}` : '';
  window.location.assign(`${config.dashboardUrl}/demo${at}#${sessionId}`);
  return true;
}

export function useVisit(): Visit {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => visit,
  );
}

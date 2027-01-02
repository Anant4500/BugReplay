// rrweb exports these numbers as TypeScript enums. Using them would load its code a second time. This file
// is apart from the Zod schemas, so the SDK can use it without adding Zod to every website.

/** Kinds of events. */
export const FULL_SNAPSHOT = 2;
export const INCREMENTAL = 3;
export const META = 4;
export const PLUGIN = 6;

/** What caused an incremental event. */
export const SOURCE_MUTATION = 0;
export const SOURCE_MOUSE = 2;
export const SOURCE_RESIZE = 4;
export const SOURCE_INPUT = 5;

/** Mouse, scroll, typing, touch, media, drag and selection. */
const VISITOR_SOURCES = new Set([1, 2, 3, 5, 6, 7, 12, 14]);

/** Whether the visitor did something, unlike a change that the page made by itself. */
export const isVisitorAction = ({ type, data }: { type: number; data?: unknown }): boolean =>
  type === INCREMENTAL &&
  VISITOR_SOURCES.has((data as { source?: number } | null | undefined)?.source ?? -1);

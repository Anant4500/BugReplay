import { MAX_TEXT_LENGTH } from '@bugreplay/shared/ingest-limits';
import type { ErrorRecord } from '@bugreplay/shared';
import { cleanStack, cleanText } from './clean-text.ts';
import { safely } from './safe.ts';

function toRecord(thrown: unknown, fallbackMessage: string): ErrorRecord {
  // Not "instanceof Error": errors from an iframe have a different Error class.
  const error = (typeof thrown === 'object' && thrown !== null ? thrown : {}) as Partial<Error>;
  const message =
    typeof error.message === 'string'
      ? error.message
      : typeof thrown === 'string'
        ? thrown
        : fallbackMessage;
  return {
    type: typeof error.name === 'string' ? error.name.slice(0, 200) : 'Error',
    message: cleanText(message, document.baseURI).slice(0, MAX_TEXT_LENGTH),
    stack: typeof error.stack === 'string' ? cleanStack(error.stack, document.baseURI) : '',
    at: Date.now(),
  };
}

/** Reports errors that nobody caught. Only listens, so the website's own handling still works. */
export function captureErrors(report: (record: ErrorRecord) => void): () => void {
  const onError = (event: ErrorEvent) => {
    safely(() => report(toRecord(event.error, event.message || 'Unknown error')));
  };
  const onRejection = (event: PromiseRejectionEvent) => {
    safely(() => report(toRecord(event.reason, 'A promise was rejected without a reason')));
  };
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  return () => {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
  };
}

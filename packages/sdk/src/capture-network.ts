import { MAX_URL_LENGTH } from '@bugreplay/shared/ingest-limits';
import type { RequestRecord } from '@bugreplay/shared';
import { cleanUrl } from './masking.ts';
import { safely } from './safe.ts';

interface StartedRequest {
  method: string;
  url: string;
  at: number;
  started: number;
}

function startRequest(method: string, url: string): StartedRequest {
  return {
    method: method.toUpperCase().slice(0, 20),
    url: cleanUrl(url, document.baseURI).slice(0, MAX_URL_LENGTH),
    at: Date.now(),
    started: performance.now(),
  };
}

/**
 * Reports the method, cleaned address, status and time of each request. It never touches bodies,
 * headers or cookies. The website gets exactly the same answers and errors as without it.
 */
export function captureNetwork(report: (record: RequestRecord) => void): () => void {
  let active = true;

  function finish(request: StartedRequest | undefined, status: number) {
    if (!request || !active) return;
    const { method, url, at, started } = request;
    safely(() => report({ method, url, status, ms: Math.round(performance.now() - started), at }));
  }

  // eslint-disable-next-line @typescript-eslint/unbound-method -- called with Reflect.apply
  const originalFetch = window.fetch;
  function recordedFetch(this: unknown, ...args: Parameters<typeof fetch>): Promise<Response> {
    const request = safely(() => {
      const [input, init] = args;
      const isRequest = input instanceof Request;
      const method = init?.method ?? (isRequest ? input.method : 'GET');
      return startRequest(method, isRequest ? input.url : String(input));
    });
    // The website receives this new promise. Watching the original on the side would mark its
    // errors as handled, and the website's own "unhandledrejection" would stop working.
    return Reflect.apply(originalFetch, this, args).then(
      (response) => {
        finish(request, response.status);
        return response;
      },
      (error: unknown) => {
        finish(request, 0);
        throw error;
      },
    );
  }
  window.fetch = recordedFetch;

  const xhr = XMLHttpRequest.prototype;
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called with Reflect.apply
  const { open: originalOpen, send: originalSend } = xhr;
  const targets = new WeakMap<XMLHttpRequest, { method: string; url: string }>();

  function recordedOpen(this: XMLHttpRequest, ...args: unknown[]) {
    safely(() => targets.set(this, { method: String(args[0]), url: String(args[1]) }));
    return Reflect.apply(originalOpen, this, args as Parameters<typeof originalOpen>);
  }
  function recordedSend(this: XMLHttpRequest, ...args: Parameters<typeof originalSend>) {
    safely(() => {
      const target = targets.get(this);
      if (!active || !target) return;
      const request = startRequest(target.method, target.url);
      this.addEventListener('loadend', () => finish(request, this.status), { once: true });
    });
    return Reflect.apply(originalSend, this, args);
  }
  xhr.open = recordedOpen;
  xhr.send = recordedSend;

  return () => {
    active = false;
    // If another tool has wrapped these since, removing ours would remove theirs too.
    if (window.fetch === recordedFetch) window.fetch = originalFetch;
    if (xhr.open === recordedOpen) xhr.open = originalOpen;
    if (xhr.send === recordedSend) xhr.send = originalSend;
  };
}

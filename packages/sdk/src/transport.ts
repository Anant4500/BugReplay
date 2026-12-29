import { GZIP_PARAM, KEY_PARAM } from '@bugreplay/shared/ingest-limits';

/** Browsers allow about 64 KB in total for requests that may outlive the page. */
export const CLOSING_BYTES = 60_000;
/** While the server cannot be reached, at most this much waits in memory. */
export const MAX_QUEUE_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 20_000;
const MAX_WAIT_MS = 30_000;

type Bytes = Uint8Array<ArrayBuffer>;

interface QueuedBatch {
  raw: Bytes;
  /** True if the batch holds a full copy of the page. */
  hasSnapshot: boolean;
  compressed?: Bytes;
  /** Set while a closing request for this batch is on its way. */
  closing?: Promise<Result>;
}

/** What the server's answer means for the batch. */
type Result = 'saved' | 'retry' | 'refused' | 'stop';

interface TransportOptions {
  endpoint: string;
  projectKey: string;
  /** The browser's own fetch, taken before the SDK wraps it. */
  fetch: typeof fetch;
  /** A batch was saved, so there is room in the queue again. */
  onSaved: (hasSnapshot: boolean) => void;
  /** The server did not want one batch. The recording now has a hole. */
  onRefused: () => void;
  /** The key or website is not allowed. Sending more is pointless. */
  onStop: () => void;
}

export type Transport = ReturnType<typeof createTransport>;

async function gzip(raw: Bytes): Promise<Bytes> {
  const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function readStatus(status: number): Result {
  if (status >= 200 && status < 300) return 'saved';
  if (status === 401 || status === 403 || status === 404) return 'stop';
  if (status === 408 || status === 429 || status >= 500) return 'retry';
  return 'refused';
}

/** Sends batches one after another. Sending a batch twice is safe: the server keeps one. */
export function createTransport(options: TransportOptions) {
  const queue: QueuedBatch[] = [];
  let sending = false;
  let stopped = false;
  /** Called when nothing is waiting any more. */
  let whenEmpty: (() => void)[] = [];

  function reportEmpty() {
    if (queue.length > 0) return;
    whenEmpty.forEach((done) => done());
    whenEmpty = [];
  }

  function addressFor(isCompressed: boolean): string {
    const url = new URL(options.endpoint);
    url.searchParams.set(KEY_PARAM, options.projectKey);
    if (isCompressed) url.searchParams.set(GZIP_PARAM, '1');
    return url.href;
  }

  async function post(batch: QueuedBatch, keepalive: boolean): Promise<Result> {
    try {
      const response = await options.fetch(addressFor(!!batch.compressed), {
        method: 'POST',
        body: batch.compressed ?? batch.raw,
        // With this type the browser sends the request at once, without asking for permission.
        headers: { 'Content-Type': 'text/plain' },
        credentials: 'omit',
        // Never tell the server the page's full address: it can contain private data.
        referrerPolicy: 'strict-origin',
        keepalive,
        // A closing page must not cancel its own last request.
        ...(!keepalive && { signal: AbortSignal.timeout(TIMEOUT_MS) }),
      });
      // Without reading the empty answer to its end, the browser's tools show the request as failed.
      await response.text().catch(() => '');
      return readStatus(response.status);
    } catch {
      return 'retry';
    }
  }

  function remove(batch: QueuedBatch) {
    const index = queue.indexOf(batch);
    if (index !== -1) queue.splice(index, 1);
    reportEmpty();
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    queue.length = 0;
    reportEmpty();
    options.onStop();
  }

  async function sendAll() {
    if (sending) return;
    sending = true;
    let failures = 0;
    while (!stopped && queue[0]) {
      const batch = queue[0];
      try {
        batch.compressed ??= await gzip(batch.raw);
      } catch {
        // An old browser without compression sends the plain batch.
      }
      const result = await (batch.closing ?? post(batch, false));
      delete batch.closing;

      if (result === 'stop') {
        stop();
      } else if (result === 'retry') {
        failures += 1;
        // 1 s, 2 s, 4 s and so on. The random part stops many visitors from retrying together.
        const wait = Math.min(1000 * 2 ** (failures - 1), MAX_WAIT_MS);
        await new Promise((resolve) => setTimeout(resolve, wait * (0.5 + Math.random() / 2)));
      } else {
        failures = 0;
        remove(batch);
        if (result === 'saved') options.onSaved(batch.hasSnapshot);
        else options.onRefused();
      }
    }
    sending = false;
  }

  const sizeOf = ({ compressed, raw }: QueuedBatch) => (compressed ?? raw).length;

  return {
    add(raw: Bytes, hasSnapshot: boolean) {
      if (stopped) return;
      queue.push({ raw, hasSnapshot });
      void sendAll();
    },

    /** Resolves to true when everything was sent, or to false after the time or if sending has ended. */
    waitUntilEmpty(timeoutMs: number): Promise<boolean> {
      return new Promise((resolve) => {
        const timer = setTimeout(() => resolve(false), timeoutMs);
        whenEmpty.push(() => {
          clearTimeout(timer);
          resolve(!stopped);
        });
        reportEmpty();
      });
    },

    isFull: () => queue.reduce((sum, batch) => sum + sizeOf(batch), 0) >= MAX_QUEUE_BYTES,

    /**
     * Called when the page may be closing. Sends copies of the waiting batches in a way that outlives
     * the page, oldest first, and returns how many bytes are left for the newest events.
     */
    sendWaitingBeforeClose(): number {
      let left = CLOSING_BYTES;
      for (const batch of queue) {
        if (sizeOf(batch) > left) continue;
        left -= sizeOf(batch);
        void post(batch, true).then((result) => {
          if (result === 'saved') remove(batch);
        });
      }
      return left;
    },

    /** Sends a last small batch at once, uncompressed, because compression would take too long. */
    addBeforeClose(raw: Bytes, hasSnapshot: boolean) {
      if (stopped) return;
      const batch: QueuedBatch = { raw, hasSnapshot };
      batch.closing = post(batch, true);
      queue.push(batch);
      void sendAll();
    },
  };
}

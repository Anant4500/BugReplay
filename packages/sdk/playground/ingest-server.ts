import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { buffer } from 'node:stream/consumers';
import { gunzipSync } from 'node:zlib';
import { ingestBatchSchema, type IngestBatch } from '@bugreplay/shared';

export interface Received {
  batch: IngestBatch;
  /** The JSON exactly as it arrived, for searching. */
  raw: string;
  /** Everything else the browser sent: the address and headers. */
  envelope: string;
}

/**
 * Stands in for the real ingest API until M4. `answer` can return another status or never answer, to
 * play a broken server. Only batches answered with 202 are kept.
 */
export async function startIngestServer(
  options: { port?: number; onBatch?: (received: Received) => void } = {},
) {
  const received: Received[] = [];
  const state = {
    received,
    methods: [] as string[],
    problems: [] as string[],
    answer: (): number | null => 202,
  };

  const server = createServer((request, response) => {
    void (async () => {
      state.methods.push(request.method ?? '');
      const status = state.answer();
      const body = await buffer(request);
      if (status === null) return;
      if (status === 202 && request.method === 'POST') {
        const isCompressed = new URL(request.url ?? '', 'http://x').searchParams.has('gzip');
        const raw = (isCompressed ? gunzipSync(body) : body).toString();
        const batch = ingestBatchSchema.parse(JSON.parse(raw));
        const envelope = `${request.url} ${JSON.stringify(request.headers)}`;
        const item = { batch, raw, envelope };
        received.push(item);
        options.onBatch?.(item);
      }
      response.writeHead(status, { 'Access-Control-Allow-Origin': '*' }).end();
    })().catch((error: unknown) => {
      state.problems.push(String(error));
      response.writeHead(400, { 'Access-Control-Allow-Origin': '*' }).end();
    });
  });
  await new Promise<void>((resolve) => server.listen(options.port ?? 0, 'localhost', resolve));
  const { port } = server.address() as AddressInfo;

  return Object.assign(state, {
    endpoint: `http://localhost:${port}/ingest/v1/batch`,
    close() {
      server.closeAllConnections();
      server.close();
    },
  });
}

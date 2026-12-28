import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';
import { startIngestServer } from './ingest-server.ts';

// Run with: npm run playground -w bugreplay-sdk
const folder = path.join(import.meta.dirname, 'recordings');
await mkdir(folder, { recursive: true });

const ingest = await startIngestServer({
  port: 4500,
  onBatch: ({ batch, raw }) => {
    const { sessionId, seq, events, errors, network } = batch;
    const size = (raw.length / 1024).toFixed(1);
    console.log(
      `Batch ${seq} of ${sessionId.slice(0, 8)}: ${events.length} events, ${errors.length} errors, ${network.length} requests, ${size} KB`,
    );
    void writeFile(path.join(folder, `${sessionId}-${seq}.json`), JSON.stringify(batch, null, 2));
  },
});
const page = await createServer({ configFile: path.join(import.meta.dirname, 'vite.config.ts') });
await page.listen();
console.log(`Open ${page.resolvedUrls?.local[0]} and use the page.`);
console.log(`Batches go to ${ingest.endpoint} and are saved in ${folder}`);

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';
import { startIngestServer } from './ingest-server.ts';

// Run with: npm run playground -w bugreplay-sdk
// To send to the real API, add a project key: npm run playground -w bugreplay-sdk -- pk_…
const projectKey = process.argv[2];
if (projectKey) process.env.VITE_PROJECT_KEY = projectKey;

const folder = path.join(import.meta.dirname, 'recordings');
await mkdir(folder, { recursive: true });

// The real API has its own endpoint, so the stand-in is only needed without a key.
if (!projectKey)
  await startIngestServer({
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
console.log(
  projectKey
    ? 'Batches go to the real API. Allow http://localhost:5199 in the project first.'
    : `Batches are printed here and saved in ${folder}`,
);

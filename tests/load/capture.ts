// For the part that runs inside the page.
/// <reference lib="dom" />
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { chromium as Chromium } from '@playwright/test';

// Run with: npx tsx tests/load/capture.ts, while `npm run live:local` is running.
// Walks through the demo shop like a person and keeps what the SDK really sends. The load test uses these
// batches, because invented ones would compress much better or worse than real ones.
const require = createRequire(path.join(import.meta.dirname, '../../apps/web/package.json'));
const { chromium } = require('@playwright/test') as { chromium: typeof Chromium };
const out = path.join(import.meta.dirname, 'batches');

interface Batch {
  events: { type: number }[];
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const sent: { raw: Buffer; compressed: number }[] = [];
await page.exposeFunction('keepBatch', (base64: string) => {
  const body = Buffer.from(base64, 'base64');
  sent.push({ raw: gunzipSync(body), compressed: body.length });
});
// Playwright does not show binary bodies, so this reads them inside the page, before the SDK keeps its own
// reference to fetch.
await page.addInitScript(() => {
  const original = window.fetch.bind(window);
  window.fetch = (input, init) => {
    // The SDK passes the address as a text or as a URL.
    const address = input instanceof Request ? input.url : input.toString();
    if (init?.body instanceof Uint8Array && address.includes('gzip=1')) {
      const { keepBatch } = window as unknown as { keepBatch: (base64: string) => void };
      keepBatch((init.body as Uint8Array & { toBase64: () => string }).toBase64());
    }
    return original(input, init);
  };
});

await page.goto('http://shop.bugreplay.localhost:8080');
await page.getByRole('button', { name: 'Yes, record my visit' }).click();
const wander = async (steps: number) => {
  for (let i = 0; i < steps; i++) {
    await page.mouse.move(200 + ((i * 97) % 800), 150 + ((i * 61) % 500), { steps: 12 });
    if (i % 3 === 0) await page.mouse.wheel(0, i % 2 ? 250 : -200);
    await page.waitForTimeout(350);
  }
};
await wander(16);
await page.getByRole('link', { name: /Dockside runner/ }).click();
for (const size of ['40', '41', '42']) {
  await page.getByRole('button', { name: size }).click();
  await wander(5);
}
await page.getByRole('button', { name: 'Add to cart' }).click();
for (const label of ['Name', 'Address', 'Coupon']) {
  await page.getByLabel(label, { exact: true }).pressSequentially('some words', { delay: 90 });
  await wander(4);
}
await page.waitForTimeout(6000);
await browser.close();

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const raw = sum(sent.map((batch) => batch.raw.length));
const compressed = sum(sent.map((batch) => batch.compressed));
console.log(`${sent.length} batches, ${raw} bytes, compressed ${compressed} bytes`);
console.log(`Compression saves ${((1 - compressed / raw) * 100).toFixed(1)} %`);

const hasPage = ({ raw: text }: { raw: Buffer }) =>
  (JSON.parse(text.toString()) as Batch).events.some(({ type }) => type === 2);
const bySize = sent.toSorted((a, b) => a.raw.length - b.raw.length);
const moves = bySize.filter((batch) => !hasPage(batch));
mkdirSync(out, { recursive: true });
/** Without the id and number, which the load test writes itself. */
const save = (name: string, batch: { raw: Buffer } | undefined) => {
  if (!batch) throw new Error(`No batch for ${name}`);
  const rest = JSON.parse(batch.raw.toString()) as Record<string, unknown>;
  delete rest.sessionId;
  delete rest.seq;
  writeFileSync(path.join(out, name), `${JSON.stringify(rest)}\n`);
};
save('page.json', bySize.find(hasPage));
save('moves.json', moves[Math.floor(moves.length / 2)]);

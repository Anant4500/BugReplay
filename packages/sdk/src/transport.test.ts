import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CLOSING_BYTES, createTransport, MAX_QUEUE_BYTES } from './transport.ts';

const bytes = (text: string) => new TextEncoder().encode(text);
/** Random data does not get smaller, so sizes stay predictable. */
function randomBytes(size: number) {
  const data = new Uint8Array(size);
  for (let i = 0; i < size; i += 65_536) crypto.getRandomValues(data.subarray(i, i + 65_536));
  return data;
}

function setUp(answer: (call: number) => number | Promise<Response>) {
  const sent: { url: URL; init: RequestInit; text: string }[] = [];
  const events = { onSaved: vi.fn(), onRefused: vi.fn(), onStop: vi.fn() };
  const transport = createTransport({
    endpoint: 'https://api.test/ingest/v1/batch',
    projectKey: 'pk_test',
    fetch: (input, init = {}) => {
      const url = new URL(input as string);
      const body = init.body as Uint8Array;
      const text = (url.searchParams.has('gzip') ? gunzipSync(body) : Buffer.from(body)).toString();
      sent.push({ url, init, text });
      const result = answer(sent.length);
      return typeof result === 'number'
        ? Promise.resolve(new Response(null, { status: result }))
        : result;
    },
    ...events,
  });
  return { transport, sent, texts: () => sent.map(({ text }) => text), ...events };
}

// Compression runs in real time, while waiting between attempts uses the fake clock, which waitFor
// moves forward. A busy computer needs more checks than the default second allows.
const eventually = (check: () => void) => vi.waitFor(check, { timeout: 10_000, interval: 20 });

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
afterEach(() => vi.useRealTimers());

test('batches are compressed and sent one after another, without cookies or the page address', async () => {
  const { transport, sent, texts } = setUp(() => 202);
  transport.add(bytes('one'), false);
  transport.add(bytes('two'), false);
  await eventually(() => expect(texts()).toEqual(['one', 'two']));
  expect(sent[0]!.url.href).toBe('https://api.test/ingest/v1/batch?key=pk_test&gzip=1');
  expect(sent[0]!.init).toMatchObject({
    method: 'POST',
    credentials: 'omit',
    referrerPolicy: 'strict-origin',
    headers: { 'Content-Type': 'text/plain' },
  });
});

test.each([500, 503, 429, 408])(
  'after a %s it waits longer each time and loses nothing',
  async (status) => {
    const { transport, texts, onSaved } = setUp((call) => (call <= 3 ? status : 202));
    transport.add(bytes('one'), false);
    transport.add(bytes('two'), false);
    await eventually(() => expect(texts()).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(200);
    expect(texts()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(10_000);
    await eventually(() => expect(texts()).toEqual(['one', 'one', 'one', 'one', 'two']));
    expect(onSaved).toHaveBeenCalledTimes(2);
  },
);

test('a lost connection is treated like a busy server', async () => {
  const { transport, texts } = setUp((call) =>
    call === 1 ? Promise.reject(new TypeError('Failed to fetch')) : 202,
  );
  transport.add(bytes('one'), false);
  await eventually(() => expect(texts()).toHaveLength(1));
  await vi.advanceTimersByTimeAsync(1000);
  await eventually(() => expect(texts()).toEqual(['one', 'one']));
});

test.each([401, 403, 404])('a %s stops all sending for good', async (status) => {
  const { transport, texts, onStop } = setUp(() => status);
  transport.add(bytes('one'), false);
  transport.add(bytes('two'), false);
  await eventually(() => expect(onStop).toHaveBeenCalledTimes(1));
  transport.add(bytes('three'), false);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(texts()).toEqual(['one']);
});

test('one refused batch is skipped and reported, and the next one is sent', async () => {
  const { transport, texts, onRefused } = setUp((call) => (call === 1 ? 400 : 202));
  transport.add(bytes('one'), false);
  transport.add(bytes('two'), false);
  await eventually(() => expect(texts()).toEqual(['one', 'two']));
  expect(onRefused).toHaveBeenCalledTimes(1);
});

test('it says when too much is waiting', () => {
  const { transport } = setUp(() => new Promise(() => {}));
  transport.add(randomBytes(MAX_QUEUE_BYTES - 1), false);
  expect(transport.isFull()).toBe(false);
  transport.add(randomBytes(1), false);
  expect(transport.isFull()).toBe(true);
});

test('before closing, waiting batches are sent again within the browser limit', () => {
  const { transport, sent } = setUp(() => new Promise(() => {}));
  transport.add(randomBytes(40_000), false);
  transport.add(randomBytes(30_000), false);
  transport.add(randomBytes(5000), false);
  const left = transport.sendWaitingBeforeClose();
  const closing = sent.filter(({ init }) => init.keepalive);
  expect(closing.map(({ init }) => (init.body as Uint8Array).length)).toEqual([40_000, 5000]);
  expect(left).toBe(CLOSING_BYTES - 45_000);
});

test('a closing batch that fails is sent normally if the page stays open', async () => {
  const { transport, sent } = setUp((call) => (call === 1 ? 500 : 202));
  transport.addBeforeClose(bytes('last'), false);
  await vi.advanceTimersByTimeAsync(1000);
  await eventually(() => expect(sent.map(({ init }) => init.keepalive)).toEqual([true, false]));
});

test('it tells when everything has arrived', async () => {
  let release: (response: Response) => void = () => {};
  const { transport } = setUp(() => new Promise((resolve) => (release = resolve)));
  await expect(transport.waitUntilEmpty(1000)).resolves.toBe(true);

  transport.add(bytes('one'), false);
  const settled = vi.fn();
  const waiting = transport.waitUntilEmpty(60_000).then(settled);
  await new Promise((resolve) => setImmediate(resolve));
  expect(settled).not.toHaveBeenCalled();
  await eventually(() => {
    release(new Response(null, { status: 202 }));
    expect(settled).toHaveBeenCalledWith(true);
  });
  await waiting;
});

test('it gives up waiting if the server is down or refuses everything', async () => {
  const down = setUp(() => 500);
  down.transport.add(bytes('one'), false);
  const slow = down.transport.waitUntilEmpty(5000);
  await vi.advanceTimersByTimeAsync(5000);
  await expect(slow).resolves.toBe(false);

  const refused = setUp(() => 401);
  refused.transport.add(bytes('one'), false);
  await expect(refused.transport.waitUntilEmpty(60_000)).resolves.toBe(false);
  await expect(refused.transport.waitUntilEmpty(60_000)).resolves.toBe(false);
});

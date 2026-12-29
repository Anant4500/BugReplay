import { randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { MAX_BATCH_BYTES } from '@bugreplay/shared';
import { expect, test } from 'vitest';
import { isSimpleEnough, MAX_JSON_DEPTH, MAX_JSON_PARTS } from './check-json-shape.ts';
import { parseBatch, unzip } from './read-batch.ts';

const batch = {
  sessionId: randomUUID(),
  seq: 0,
  url: 'https://shop.test/',
  events: [{ type: 4, timestamp: 1766000000000, data: { href: 'https://shop.test/' } }],
  errors: [],
  network: [],
};
const bytes = (value: unknown) => Buffer.from(JSON.stringify(value));
const withData = (data: string) =>
  Buffer.from(JSON.stringify(batch).replace('{"href":"https://shop.test/"}', () => data));
const nested = (depth: number) => '['.repeat(depth) + ']'.repeat(depth);

test('reads a batch', async () => {
  expect(parseBatch(await unzip(gzipSync(bytes(batch))))).toEqual(batch);
});

// Built here, because that takes most of the time. The test's time limit is for stopping it.
const bomb = gzipSync(Buffer.alloc(300 * 1024 * 1024));

test('T06: a gzip bomb is stopped early, without using its memory', async () => {
  expect(bomb.length).toBeLessThan(400 * 1024);
  const before = process.memoryUsage().rss;
  await expect(unzip(bomb)).rejects.toMatchObject({ code: 'too_large' });
  expect(process.memoryUsage().rss - before).toBeLessThan(60 * 1024 * 1024);
});

test('exactly the maximum size is still read', async () => {
  const empty = bytes({ ...batch, padding: '' }).length;
  const full = bytes({ ...batch, padding: 'x'.repeat(MAX_BATCH_BYTES - empty) });
  expect(full.length).toBe(MAX_BATCH_BYTES);
  expect(parseBatch(await unzip(gzipSync(full)))).toMatchObject({ seq: 0 });
});

test.each([
  ['cut-off gzip', gzipSync(bytes(batch)).subarray(0, 40)],
  ['plain text marked as gzip', bytes(batch)],
  ['an empty body', Buffer.alloc(0)],
])('T07: %s is refused', async (_name, body) => {
  await expect(unzip(body)).rejects.toMatchObject({ code: 'invalid_batch' });
});

const refused = expect.objectContaining({ code: 'invalid_batch' }) as Error;

test.each([
  ['gzip not marked as gzip', gzipSync(bytes(batch))],
  ['an empty body', Buffer.alloc(0)],
  ['broken JSON', Buffer.from('{"sessionId":')],
  ['null', bytes(null)],
  ['a list', bytes([batch])],
  ['a missing part', bytes({ ...batch, events: undefined })],
  ['a session id that is a path', bytes({ ...batch, sessionId: '../../etc/passwd' })],
  ['a negative number', bytes({ ...batch, seq: -1 })],
  ['a broken number', bytes({ ...batch, seq: 1.5 })],
  ['an event without a time', bytes({ ...batch, events: [{ type: 4, data: {} }] })],
])('T07: %s is refused', (_name, body) => {
  expect(() => parseBatch(body)).toThrow(refused);
});

test('the refusal names the field but not its value', () => {
  const wrongUrl = bytes({ ...batch, url: 'secret-value'.repeat(200) });
  expect(() => parseBatch(wrongUrl)).toThrow('Wrong format at "url"');
  expect(() => parseBatch(Buffer.from('secret-value'))).toThrow('The body is not valid JSON');
});

test.each([
  ['nested too deep', nested(MAX_JSON_DEPTH)],
  ['millions of nested lists', nested(2_000_000)],
  ['too many empty lists', `[${Array(MAX_JSON_PARTS).fill('[]').join(',')}]`],
  ['too many empty objects', `[${Array(MAX_JSON_PARTS).fill('{}').join(',')}]`],
])('JSON that would block the server is refused before parsing: %s', (_name, data) => {
  expect(() => parseBatch(withData(data))).toThrow('too many or too deep parts');
});

test('a large, deep but realistic page is accepted', () => {
  // 500 elements inside each other, each written the way rrweb does.
  const element = (children: string) =>
    `{"type":2,"tagName":"div","attributes":{},"childNodes":[${children}],"id":1}`;
  let deep = '';
  for (let level = 0; level < 500; level += 1) deep = element(deep);
  const wide = Array.from({ length: 45_000 }, () => element('{"type":3,"textContent":"","id":2}'));
  const page = `{"node":${element([deep, ...wide].join(','))}}`;
  expect(page.length).toBeGreaterThan(4_000_000);
  expect(parseBatch(withData(page)).events).toHaveLength(1);
});

test('brackets inside text do not count', () => {
  const text = `${'['.repeat(MAX_JSON_PARTS + 1)}\\"\\\\`;
  expect(isSimpleEnough(Buffer.from(`["${text}",{"a":"]"}]`))).toBe(true);
  // An escaped quote does not end the text, and a real one does.
  expect(isSimpleEnough(Buffer.from(`["\\\\",${nested(MAX_JSON_DEPTH)}]`))).toBe(false);
});

// A k6 script. `npm run load` prepares its files and starts it.
import { check } from 'k6';
import http from 'k6/http';
import { Counter } from 'k6/metrics';

const RATE = Number(__ENV.RATE);
const SECONDS = Number(__ENV.SECONDS);
/** One visit of a minute: a full copy of the page, and then what the visitor does. */
const BATCHES_PER_VISIT = 12;

const keys = JSON.parse(open('/work/keys.json'));
const page = new Uint8Array(open('/work/page.gz', 'b'));
const moves = new Uint8Array(open('/work/moves.gz', 'b'));
const sentBytes = new Counter('sent_bytes');

export const options = {
  scenarios: {
    // Sends at a fixed rate, whether the server keeps up or not, like real visitors.
    visitors: {
      executor: 'constant-arrival-rate',
      rate: RATE,
      timeUnit: '1s',
      duration: `${SECONDS}s`,
      preAllocatedVUs: 100,
      maxVUs: 1000,
    },
  },
  summaryTrendStats: ['med', 'p(95)', 'p(99)', 'max'],
  discardResponseBodies: true,
};

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

/**
 * A valid gzip part that is not compressed. Gzip parts can be joined, so every request gets its own id in
 * front of the real compressed batch, although k6 cannot compress by itself.
 */
function plainGzip(text) {
  const bytes = Array.from(text, (letter) => letter.charCodeAt(0));
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  crc = (crc ^ 0xffffffff) >>> 0;
  const n = bytes.length;
  const number = (value) => [value & 255, (value >>> 8) & 255, (value >>> 16) & 255, value >>> 24];
  const size = [n & 255, n >>> 8, ~n & 255, (~n >>> 8) & 255];
  return [31, 139, 8, 0, 0, 0, 0, 0, 0, 255, 1, ...size, ...bytes, ...number(crc), ...number(n)];
}

const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () =>
    Math.floor(Math.random() * 16).toString(16),
  );

let visit = { id: uuid(), seq: 0, key: keys[0], address: '10.0.0.1' };

export default function () {
  if (visit.seq === 0 || visit.seq === BATCHES_PER_VISIT) {
    const part = () => Math.floor(Math.random() * 250) + 1;
    visit = {
      id: uuid(),
      seq: 0,
      key: keys[Math.floor(Math.random() * keys.length)],
      address: `10.${part()}.${part()}.${part()}`,
    };
  }
  const rest = visit.seq === 0 ? page : moves;
  const start = plainGzip(`{"sessionId":"${visit.id}","seq":${visit.seq},`);
  const body = new Uint8Array(start.length + rest.length);
  body.set(start);
  body.set(rest, start.length);
  visit.seq += 1;

  const reply = http.post(`http://api:4000/ingest/v1/batch?key=${visit.key}&gzip=1`, body.buffer, {
    headers: {
      'Content-Type': 'text/plain',
      Origin: 'https://load.test',
      // Every visit has its own address, as in reality. The limits per address stay switched on.
      'X-Forwarded-For': visit.address,
    },
  });
  sentBytes.add(body.length);
  check(reply, { saved: ({ status }) => status === 202 });
}

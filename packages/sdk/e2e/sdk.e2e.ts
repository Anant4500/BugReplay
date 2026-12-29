import { test as base, expect, type Page } from '@playwright/test';
import { startIngestServer } from '../playground/ingest-server.ts';
import type { BugReplay, InitOptions } from '../src/index.ts';

declare global {
  interface Window {
    bugreplay: BugReplay;
    showEnd: (events: unknown[]) => void;
    seen: string[];
  }
}

type Ingest = Awaited<ReturnType<typeof startIngestServer>>;
type Open = (path?: string, options?: Partial<InitOptions>) => Promise<void>;

const FULL_SNAPSHOT = 2;

const test = base.extend<{ ingest: Ingest; open: Open; pageErrors: string[] }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright requires this form
  ingest: async ({}, use) => {
    const ingest = await startIngestServer();
    await use(ingest);
    ingest.close();
    // Every batch must match the format that M4 will accept.
    expect(ingest.problems).toEqual([]);
  },
  pageErrors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await use(errors);
  },
  open: async ({ page, ingest }, use) => {
    await use(async (path = '/', options = {}) => {
      const settings = JSON.stringify({ endpoint: ingest.endpoint, ...options });
      // For every tab of this test, because a duplicated tab needs the settings too.
      await page.context().addInitScript((name) => {
        window.name = name;
      }, settings);
      await page.goto(path);
      await page.waitForFunction(() => 'bugreplay' in window);
    });
  },
});

const allText = (ingest: Ingest) =>
  ingest.received.map(({ raw, envelope }) => raw + envelope).join('\n');
/**
 * The batches in order, each one once. A batch may arrive twice, because a closing page sends it again
 * to be safe. The copies must be identical, since the server keeps only one of them.
 */
function uniqueBatches(ingest: Ingest) {
  const unique = new Map<string, (typeof ingest.received)[number]>();
  for (const item of ingest.received) {
    const key = `${item.batch.sessionId}:${item.batch.seq}`;
    expect(unique.get(key)?.raw ?? item.raw).toBe(item.raw);
    unique.set(key, item);
  }
  return [...unique.values()].map(({ batch }) => batch).sort((a, b) => a.seq - b.seq);
}
const seqs = (ingest: Ingest) => uniqueBatches(ingest).map(({ seq }) => seq);
const snapshots = (ingest: Ingest) =>
  uniqueBatches(ingest)
    .flatMap(({ events }) => events)
    .filter((e) => e.type === FULL_SNAPSHOT);

/** Waits until something the page just did has arrived. */
const waitForText = (ingest: Ingest, text: string) =>
  expect.poll(() => allText(ingest), { timeout: 9000 }).toContain(text);

/** Shows a new line of text, so a test can tell that everything before it has arrived. */
const addMarker = (page: Page, text: string) =>
  page.evaluate((value) => document.body.append(value), text);

test('the first batch arrives at once and needs no permission request', async ({
  ingest,
  open,
}) => {
  await open();
  await expect.poll(() => snapshots(ingest).length, { timeout: 2000 }).toBe(1);
  expect(ingest.received[0]!.batch.seq).toBe(0);
  expect(allText(ingest)).toContain('Welcome to the test shop');
  expect(ingest.methods).not.toContain('OPTIONS');
});

test('T01: nothing typed or pre-filled ever leaves the browser', async ({ page, ingest, open }) => {
  await open();
  await page.fill('#email', 'typed-email@secret.test');
  await page.locator('#password').pressSequentially('typed-password');
  // Many sites have a "show password" button that turns the field into plain text.
  await page.locator('#password').evaluate((input: HTMLInputElement) => (input.type = 'text'));
  await page.locator('#password').pressSequentially('-shown');
  await page.locator('#card').pressSequentially('4242424242424242');
  await page.fill('#prefilled', '');
  await page.fill('#address', 'typed-address');
  await page.locator('#note').pressSequentially('typed-note');
  await page.selectOption('#size', 'Large');
  // A new full copy of the page must be as clean as the first one.
  await page.reload();
  await page
    .locator('#card')
    .evaluate((i: HTMLInputElement) => i.setAttribute('value', 'attr-secret'));
  await addMarker(page, 'everything-arrived');
  await waitForText(ingest, 'everything-arrived');

  const text = allText(ingest);
  for (const secret of [
    'typed-',
    'secret.test',
    '4242',
    'prefilled-secret',
    'textarea-secret',
    'note-secret',
    'attr-secret',
    'csrf-field-secret',
    'csrf-meta-secret',
  ]) {
    expect(text).not.toContain(secret);
  }
  expect(text).toContain('****');
});

test('with maskAllInputs off, passwords and hidden fields are still hidden', async ({
  page,
  ingest,
  open,
}) => {
  await open('/', { maskAllInputs: false });
  await page.fill('#email', 'visible-email');
  await page.fill('#password', 'typed-password');
  await page.locator('#password').evaluate((input: HTMLInputElement) => (input.type = 'text'));
  await page.locator('#password').pressSequentially('-shown');
  await addMarker(page, 'everything-arrived');
  await waitForText(ingest, 'everything-arrived');
  const text = allText(ingest);
  expect(text).toContain('visible-email');
  for (const secret of ['typed-password', '-shown', 'csrf-field-secret']) {
    expect(text).not.toContain(secret);
  }
});

test('T02: private areas are never sent, with the default and a custom selector', async ({
  page,
  ingest,
  open,
}) => {
  await open('/', { blockSelector: '.customer' });
  await page.evaluate(() => {
    document.getElementById('balance')!.textContent = 'changed-secret';
    document.querySelector('.customer')!.append('more-secret');
  });
  await page.fill('#private-input', 'typed-secret');
  await addMarker(page, 'everything-arrived');
  await waitForText(ingest, 'everything-arrived');
  for (const secret of ['private-area', 'custom-area', 'changed-', 'more-', 'typed-']) {
    expect(allText(ingest)).not.toContain(secret);
  }
});

test('addresses lose their private parts everywhere, even in headers', async ({
  page,
  ingest,
  open,
}) => {
  await open('/?token=page-secret#hash-secret');
  await page.evaluate(() => {
    document.getElementById('next')!.setAttribute('href', '/orders?key=new-link-secret');
    history.pushState(null, '', '/?token=pushed-secret');
  });
  await page.click('#fail');
  await addMarker(page, 'everything-arrived');
  await waitForText(ingest, 'everything-arrived');
  const text = allText(ingest);
  expect(text).not.toMatch(/(page|hash|link|pushed|request)-secret/);
  expect(text).toContain('http://localhost:5199/reset');
  expect(text).toContain('http://localhost:5199/orders');
});

test('errors, warnings and requests are recorded without private parts', async ({
  page,
  ingest,
  open,
}) => {
  await open();
  await page.click('#crash');
  await page.click('#fail');
  await page.evaluate(() => {
    console.log('plain-log');
    console.warn('low stock', { password: 'console-secret', item: 7 });
    void Promise.reject(new RangeError('promise-problem'));
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', '/no-such-xhr?key=xhr-secret');
    xhr.send('body-secret');
  });
  await expect
    .poll(() => ingest.received.flatMap(({ batch }) => batch.network).length, { timeout: 9000 })
    .toBe(2);

  const errors = ingest.received.flatMap(({ batch }) => batch.errors);
  expect(errors).toMatchObject([
    { type: 'TypeError', message: 'Cannot pay for :hidden' },
    { type: 'RangeError', message: 'promise-problem' },
  ]);
  expect(errors[0]!.stack).toMatch(/main\.ts:\d+:\d+/);

  const network = ingest.received.flatMap(({ batch }) => batch.network);
  expect(network).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ method: 'POST', url: 'http://localhost:5199/no-such-page' }),
      expect.objectContaining({ method: 'PUT', url: 'http://localhost:5199/no-such-xhr' }),
    ]),
  );
  const text = allText(ingest);
  expect(text).toContain('low stock');
  expect(text).not.toMatch(/plain-log|(console|xhr|body|request)-secret/);
});

test('after a reload and on the next page the numbers continue', async ({ page, ingest, open }) => {
  await open();
  await expect.poll(() => snapshots(ingest).length).toBe(1);
  await page.reload();
  await expect.poll(() => snapshots(ingest).length).toBe(2);
  await page.click('#next');
  await expect.poll(() => snapshots(ingest).length).toBe(3);

  expect(new Set(ingest.received.map(({ batch }) => batch.sessionId)).size).toBe(1);
  expect(seqs(ingest)).toEqual(seqs(ingest).map((_, index) => index));
});

test('a tab that copies the storage gets its own session', async ({
  page,
  context,
  ingest,
  open,
}) => {
  await open();
  const opened = context.waitForEvent('page');
  // Like "Duplicate tab", this copies sessionStorage while the first page is still open.
  await page.evaluate(() => void window.open('/'));
  const copy = await opened;
  await copy.waitForFunction(() => 'bugreplay' in window);
  const ids = await Promise.all(
    [page, copy].map((tab) => tab.evaluate(() => window.bugreplay.getSessionId())),
  );
  expect(ids[0]).toBeTruthy();
  expect(ids[1]).toBeTruthy();
  expect(ids[0]).not.toBe(ids[1]);
  await expect.poll(() => snapshots(ingest).length).toBe(2);
});

test('the last events still arrive when the page closes', async ({ page, ingest, open }) => {
  await open();
  await expect.poll(() => snapshots(ingest).length).toBe(1);
  await page.click('#add');
  await page.close({ runBeforeUnload: true });
  await expect.poll(() => allText(ingest), { timeout: 2000 }).toContain('Shoes 1');
});

test('a visit of a split second still delivers the page', async ({ page, ingest, open }) => {
  await open();
  await page.goto('about:blank');
  await expect.poll(() => snapshots(ingest).length, { timeout: 2000 }).toBeGreaterThan(0);
});

for (const [name, answer] of [
  ['answers with errors', () => 500],
  ['never answers', () => null],
  ['refuses the key', () => 403],
] as const) {
  test(`T13: the website works when the server ${name}`, async ({
    page,
    ingest,
    open,
    pageErrors,
  }) => {
    ingest.answer = answer;
    await open();
    await page.click('#add');
    await page.click('#add');
    await expect(page.locator('#cart li')).toHaveCount(2);
    const status = await page.evaluate(async () => (await fetch('/')).status);
    expect(status).toBe(200);
    await page.reload();
    await page.click('#add');
    await expect(page.locator('#cart li')).toHaveCount(1);
    expect(pageErrors).toEqual([]);
  });
}

test('when the server comes back, nothing is missing', async ({ page, ingest, open }) => {
  ingest.answer = () => 503;
  await open();
  await page.click('#add');
  await page.waitForTimeout(1500);
  expect(ingest.received).toHaveLength(0);
  ingest.answer = () => 202;
  await waitForText(ingest, 'Shoes 1');
  expect(seqs(ingest)).toEqual(seqs(ingest).map((_, index) => index));
  expect(ingest.received[0]!.batch.events.some((e) => e.type === FULL_SNAPSHOT)).toBe(true);
});

test('a refused key stops the recording and its requests', async ({ page, ingest, open }) => {
  ingest.answer = () => 401;
  await open();
  await expect.poll(() => ingest.methods.length).toBe(1);
  await page.click('#add');
  await page.waitForTimeout(6000);
  expect(ingest.methods).toHaveLength(1);
});

test('a page that the server always refuses as too large does not send forever', async ({
  page,
  ingest,
  open,
}) => {
  ingest.answer = () => 413;
  await open();
  await page.waitForTimeout(1500);
  await page.click('#add');
  await page.waitForTimeout(5500);
  expect(ingest.methods.length).toBeLessThanOrEqual(3);
  expect(await page.evaluate(() => window.fetch.name)).toBe('fetch');
});

test('the browser functions behave exactly as before for the website', async ({ page, open }) => {
  await open();
  const result = await page.evaluate(async () => {
    window.seen = [];
    window.addEventListener('unhandledrejection', () => window.seen.push('unhandled'));
    const caught = await fetch('http://localhost:1/').catch((error: Error) => error.name);
    await new Promise((resolve) => setTimeout(resolve, 50));
    const afterCaught = window.seen.length;
    void fetch('http://localhost:1/');
    await new Promise((resolve) => setTimeout(resolve, 200));

    const sheet = document.styleSheets[0]!;
    let cssError = 'none';
    try {
      sheet.insertRule('not a rule');
    } catch (error) {
      cssError = (error as Error).name;
    }
    const posted = await fetch(new Request('/', { method: 'HEAD' }));
    return { caught, afterCaught, unhandled: window.seen, cssError, posted: posted.ok };
  });
  expect(result).toEqual({
    caught: 'TypeError',
    afterCaught: 0,
    unhandled: ['unhandled'],
    cssError: 'SyntaxError',
    posted: true,
  });
});

test('the SDK never records its own requests', async ({ page, ingest, open }) => {
  await open();
  await page.click('#add');
  await waitForText(ingest, 'Shoes 1');
  await page.click('#add');
  await waitForText(ingest, 'Shoes 2');
  expect(ingest.received.flatMap(({ batch }) => batch.network)).toEqual([]);
});

test('stop sends the rest, restores the browser functions and records nothing more', async ({
  page,
  ingest,
  open,
}) => {
  await open();
  await expect.poll(() => snapshots(ingest).length).toBe(1);
  await page.click('#add');
  const state = await page.evaluate(() => {
    window.bugreplay.stop();
    window.bugreplay.stop();
    // eslint-disable-next-line @typescript-eslint/unbound-method -- only read as text
    return { id: window.bugreplay.getSessionId(), native: String(window.fetch) };
  });
  expect(state.id).toBeNull();
  expect(state.native).toContain('[native code]');
  await expect.poll(() => allText(ingest), { timeout: 2000 }).toContain('Shoes 1');
  await page.click('#add');
  await page.waitForTimeout(6000);
  expect(allText(ingest)).not.toContain('Shoes 2');
});

for (const [name, options] of [
  ['a wrong key', { projectKey: 'secret' }],
  ['a wrong address', { endpoint: '/ingest' }],
  ['a broken private selector', { blockSelector: '.a[' }],
] as const) {
  test(`${name} records nothing and does not break the page`, async ({
    page,
    ingest,
    open,
    pageErrors,
  }) => {
    const warnings: string[] = [];
    page.on('console', (message) => warnings.push(message.text()));
    await open('/', options);
    await page.click('#add');
    await expect(page.locator('#cart li')).toHaveCount(1);
    expect(warnings.join()).toContain('[BugReplay] Recording did not start');
    expect(pageErrors).toEqual([]);
    expect(ingest.methods).toEqual([]);
  });
}

test('the recording can be rebuilt into the same page', async ({ page, ingest, open }) => {
  await open();
  await page.fill('#email', 'typed-email');
  await page.click('#add');
  await page.click('#add');
  await waitForText(ingest, 'Shoes 2');
  const events = uniqueBatches(ingest).flatMap((batch) => batch.events);

  await page.goto('/replay.html');
  await page.waitForFunction(() => 'showEnd' in window);
  await page.evaluate((all) => window.showEnd(all), events);
  const replay = page.frameLocator('#player iframe');
  await expect(replay.locator('h1')).toHaveText('Welcome to the test shop');
  await expect(replay.locator('#cart li')).toHaveText(['Shoes 1', 'Shoes 2']);
  await expect(replay.locator('#email')).toHaveValue('****');
  await expect(replay.locator('#balance')).toHaveCount(0);
});

test('after a long outage, recording continues from a fresh copy of the page', async ({
  page,
  ingest,
  open,
}) => {
  await open();
  await expect.poll(() => snapshots(ingest).length).toBe(1);
  ingest.answer = () => 503;
  // Random text cannot be compressed, so this quickly fills the 2 MB that may wait.
  await page.evaluate(async () => {
    for (let i = 0; i < 14; i++) {
      const bytes = crypto.getRandomValues(new Uint8Array(60_000));
      const filler = Array.from(bytes, (b) => String.fromCharCode(0x4e00 + b * 80)).join('');
      const holder = document.createElement('p');
      holder.id = 'filler';
      holder.textContent = `${filler} ${filler.split('').reverse().join('')}`;
      document.getElementById('filler')?.remove();
      document.body.append(holder);
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    document.getElementById('filler')?.remove();
  });
  await page.waitForTimeout(500);
  await page.click('#add');
  ingest.answer = () => 202;

  await expect.poll(() => snapshots(ingest).length, { timeout: 25_000 }).toBe(2);
  expect(JSON.stringify(snapshots(ingest)[1])).toContain('Shoes 1');
  expect(seqs(ingest)).toEqual(seqs(ingest).map((_, index) => index));
});

test('a visitor who returns after a long break gets a new session', async ({
  page,
  ingest,
  open,
}) => {
  await page.clock.install();
  await open();
  await page.clock.runFor(1000);
  await expect.poll(() => snapshots(ingest).length).toBe(1);
  const before = await page.evaluate(() => window.bugreplay.getSessionId());

  await page.clock.fastForward('31:00');
  await addMarker(page, 'changed-while-away');
  await page.clock.runFor(6000);
  expect(allText(ingest)).not.toContain('changed-while-away');

  await page.click('#add');
  await page.clock.runFor(6000);
  await expect.poll(() => snapshots(ingest).length).toBe(2);
  const after = await page.evaluate(() => window.bugreplay.getSessionId());
  expect(after).not.toBe(before);
  const batches = ingest.received.filter(({ batch }) => batch.sessionId === after);
  expect(batches[0]!.batch.seq).toBe(0);
  expect(batches[0]!.raw).toContain('changed-while-away');
});

test('a page restored by the Back button continues with a fresh copy', async ({
  page,
  ingest,
  open,
}) => {
  await open();
  await expect.poll(() => snapshots(ingest).length).toBe(1);
  // Test browsers do not keep old pages in memory, so this plays the browser's two events.
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await expect.poll(() => snapshots(ingest).length).toBe(2);
  expect(new Set(ingest.received.map(({ batch }) => batch.sessionId)).size).toBe(1);
});

test('flush() sends what just happened at once and says when it has arrived', async ({
  page,
  ingest,
  open,
}) => {
  await open();
  await waitForText(ingest, 'Welcome to the test shop');
  await addMarker(page, 'just now');
  // Without flush(), this would take up to five seconds.
  expect(await page.evaluate(() => window.bugreplay.flush())).toBe(true);
  expect(allText(ingest)).toContain('just now');

  await page.evaluate(() => window.bugreplay.stop());
  expect(await page.evaluate(() => window.bugreplay.flush())).toBe(false);
});

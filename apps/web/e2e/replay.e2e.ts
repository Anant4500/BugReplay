import type { Page } from '@playwright/test';
import { apiUrl, shopUrl } from './env.ts';
import {
  addLine,
  consoleMessage,
  element,
  expect,
  inbox,
  logIn,
  pageAt,
  START,
  test,
  type Event,
} from './fixtures.ts';

const recorded = (page: Page) => page.frameLocator('[data-testid=stage] iframe');
const position = (page: Page) => page.getByLabel('Position');
const seconds = async (page: Page) => Number(await position(page).inputValue()) / 1000;

/** Addresses are shown without "http://". */
const shopName = shopUrl.replace('http://', '');

async function openRecording(page: Page, id: string, query = '') {
  await page.goto(`/recordings/${id}${query}`);
  await page.getByRole('region', { name: 'What happened' }).waitFor();
}

test('a real visit is recorded, stored and played back', async ({ page, context, account }) => {
  // The visitor's own tab, with the real SDK sending to the real API.
  const shop = await context.newPage();
  await shop.addInitScript(
    (name) => (window.name = name),
    JSON.stringify({
      projectKey: account.publicKey,
      endpoint: `${apiUrl}/ingest/v1/batch`,
    }),
  );
  await shop.goto(`${shopUrl}/`);
  await shop.fill('#password', 'typed-password');
  await shop.click('#add');
  await shop.waitForTimeout(1200);
  await shop.click('#crash');
  await shop.click('#fail');
  await shop.waitForTimeout(1200);
  await shop.click('#add');
  await shop.click('#next');
  await shop.getByRole('heading', { name: 'Second page' }).waitFor();
  await shop.waitForTimeout(500);
  await shop.goto('about:blank');

  await page.goto(`/projects/${account.projectId}`);
  await page.getByRole('link', { name: shopName }).click();
  await expect(recorded(page).locator('h1')).toHaveText('Welcome to the test shop');
  await expect(recorded(page).locator('#cart li')).toHaveCount(0);

  // T02: the private area is an empty box.
  await expect(recorded(page).locator('section')).toHaveText('');

  // Choosing the error goes to the moment when it happened.
  await page.getByRole('button', { name: /Cannot pay for :hidden/ }).click();
  expect(await seconds(page)).toBeGreaterThan(1);
  await expect(recorded(page).locator('#cart li')).toHaveText(['Shoes 1']);
  await expect(recorded(page).locator('#password')).toHaveValue('****');
  await expect(page.getByTestId('error-mark')).toHaveCount(1);

  await page.getByRole('button', { name: /^Network/ }).click();
  await expect(page.getByRole('button', { name: /POST .*404 Failed/ })).toContainText(
    `${shopName}/no-such-page`,
  );

  // The visit continues on the second page.
  await position(page).press('End');
  await expect(recorded(page).locator('h1')).toHaveText('Second page');
  await position(page).press('Home');
  await expect(recorded(page).locator('h1')).toHaveText('Welcome to the test shop');
});

test('plays to the end by itself, and can be paused and played again', async ({
  page,
  account,
}) => {
  const id = await account.send([
    { events: [...pageAt(0, ['Start']), addLine(400, 'one'), addLine(1500, 'two')] },
  ]);
  await openRecording(page, id);
  await page.getByRole('button', { name: 'Play' }).click();
  await expect(recorded(page).locator('.line')).toHaveText(['one']);
  await page.getByRole('button', { name: 'Pause' }).click();
  const paused = await seconds(page);
  await page.waitForTimeout(400);
  expect(await seconds(page)).toBe(paused);

  await page.getByRole('button', { name: 'Play' }).click();
  await page.getByRole('button', { name: 'Replay' }).waitFor();
  await expect(recorded(page).locator('.line')).toHaveText(['one', 'two']);
  await page.getByRole('button', { name: 'Replay' }).click();
  await expect(recorded(page).locator('.line')).toHaveCount(0);
});

test('the same error from two visitors is one entry, which leads to its moment', async ({
  page,
  context,
  account,
}) => {
  for (const visitor of [1, 2]) {
    const shop = await context.newPage();
    await shop.addInitScript(
      (name) => (window.name = name),
      JSON.stringify({
        projectKey: account.publicKey,
        endpoint: `${apiUrl}/ingest/v1/batch`,
      }),
    );
    await shop.goto(`${shopUrl}/`);
    await shop.click('#add');
    await shop.waitForTimeout(2600);
    for (let click = 0; click < visitor; click++) await shop.click('#crash');
    await shop.waitForTimeout(300);
    await shop.goto('about:blank');
    await shop.close();
  }

  await page.goto(`/projects/${account.projectId}/errors`);
  await expect(async () => {
    await page.getByRole('button', { name: 'Refresh' }).click();
    await expect(page.getByText('3 times')).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 10_000 });
  await expect(page.getByRole('link', { name: 'Cannot pay for :hidden' })).toHaveCount(1);

  await page.getByRole('link', { name: 'Cannot pay for :hidden' }).click();
  await expect(page.getByText(/Recorded in 2 visits/)).toBeVisible();
  await page.getByRole('link', { name: shopName }).first().click();
  // Two seconds before the error: the item is already in the cart, and nothing is broken yet.
  await expect(recorded(page).locator('#cart li')).toHaveText(['Shoes 1']);
  const start = await seconds(page);
  await page
    .getByRole('button', { name: /Cannot pay for :hidden/ })
    .first()
    .click();
  expect((await seconds(page)) - start).toBeCloseTo(2, 0);
  expect(start).toBeGreaterThan(0);
});

test('a new error sends one email, which leads to the replay and to the switch', async ({
  page,
  context,
  account,
}) => {
  const error = {
    type: 'TypeError',
    message: 'Cannot read total, see https://evil.test',
    stack: 'at pay (https://shop.test/checkout.js:1:1)',
    at: START + 3000,
  };
  const events = [...pageAt(START, ['Shop']), consoleMessage(START + 4000, 'warn', 'end')];
  for (let visit = 0; visit < 3; visit++) await account.send([{ events, errors: [error] }]);
  await expect.poll(() => inbox(account.email), { timeout: 10_000 }).toHaveLength(1);

  const [email] = await inbox(account.email);
  expect(email!.subject).toBe('[Shop] New error: TypeError');
  const mail = await context.newPage();
  await mail.setContent(email!.html);
  // The address in the made-up error is gone, so only our own links are left.
  await expect(mail.getByText('Cannot read total, see [address removed]')).toBeVisible();
  await expect(mail.getByRole('link')).toHaveText(['Watch it happen', 'Switch alerts off']);

  await page.goto((await mail.getByRole('link').first().getAttribute('href'))!);
  await expect(page.getByText(/Recorded in 3 visits/)).toBeVisible();

  await page.goto((await mail.getByRole('link').last().getAttribute('href'))!);
  const option = page.getByRole('checkbox', { name: 'Email me about new errors' });
  await expect(option).toBeChecked();
  await option.click();
  await expect(option).not.toBeChecked();
  await page.reload();
  await expect(option).not.toBeChecked();
  expect(await inbox(account.email)).toHaveLength(1);
});

// The last page appears a few milliseconds before the end. The lengths cover every way of rounding.
for (const length of [1300, 1341, 1350, 1399]) {
  test(`the end of a recording of ${length} ms can be reached`, async ({ page, account }) => {
    const id = await account.send([
      { events: [...pageAt(0, ['First']), ...pageAt(length - 3, ['Last'])] },
      { events: [consoleMessage(length, 'warn', 'end')] },
    ]);
    await openRecording(page, id);
    await position(page).press('End');
    await page.waitForTimeout(300);
    await expect(recorded(page).locator('body')).toHaveText('Last');
    await position(page).press('Home');
    await expect(recorded(page).locator('body')).toHaveText('First');
  });
}

test('a link opens the recording at its moment', async ({ page, account }) => {
  const id = await account.send([
    { events: [...pageAt(0, ['Start']), addLine(3000, 'early'), addLine(9000, 'late')] },
  ]);
  await openRecording(page, id, '?t=5');
  await expect(recorded(page).locator('.line')).toHaveText(['early']);
  expect(await seconds(page)).toBe(5);
  await openRecording(page, id, '?t=nonsense');
  await expect(recorded(page).locator('body')).toHaveText('Start');
});

test('T15: nothing inside a recording can run, navigate or reach the dashboard', async ({
  page,
  account,
  pageErrors,
}) => {
  const requests: { url: string; referer: string | undefined }[] = [];
  page.on('request', (request) =>
    requests.push({ url: request.url(), referer: request.headers().referer }),
  );
  const attack = (name: string) => `top.hacked = '${name}'; fetch('${apiUrl}/ran-${name}')`;
  const message = `<img src=x onerror="${attack('console')}"><script>${attack('message')}</script>`;
  const id = await account.send([
    {
      events: [
        ...pageAt(
          0,
          [
            'Harmless text',
            element('script', {}, [attack('script')]),
            element('img', { src: `${shopUrl}/missing.png`, onerror: attack('image') }),
            element('iframe', { srcdoc: `<script>${attack('frame')}</script>` }),
            element('iframe', { src: `javascript:${attack('address')}` }),
            element('object', { data: `data:text/html,<script>${attack('object')}</script>` }),
            element('svg', { onload: attack('svg') }),
            element('a', { href: `javascript:${attack('link')}` }, ['Link']),
          ],
          [element('meta', { 'http-equiv': 'refresh', content: `0;url=${shopUrl}/second.html` })],
        ),
        consoleMessage(100, 'error', message),
        addLine(1500, 'end'),
      ],
      url: `${shopUrl}/"><script>${attack('title')}</script>`,
      errors: [{ type: message, message, stack: message, at: START + 200 }],
      network: [{ method: 'GET', url: message, status: 500, ms: 1, at: START + 300 }],
    },
  ]);
  await openRecording(page, id);
  await expect(recorded(page).locator('body')).toContainText('Harmless text');
  await page.getByRole('button', { name: 'Play' }).click();
  await page.getByRole('button', { name: 'Replay' }).waitFor();

  // The tags are shown as text.
  const panel = page.getByRole('region', { name: 'What happened' });
  await expect(panel).toContainText('<script>top.hacked');
  await page.getByRole('button', { name: /^Network/ }).click();
  await expect(panel).toContainText('<script>top.hacked');
  await expect(panel.locator('img, script')).toHaveCount(0);

  expect(await page.evaluate(() => 'hacked' in window)).toBe(false);
  expect(requests.filter(({ url }) => url.includes('/ran-'))).toEqual([]);
  await expect(page.locator('[data-testid=stage] iframe')).toHaveAttribute(
    'sandbox',
    'allow-same-origin',
  );
  await expect(recorded(page).locator('.line')).toHaveText('end');
  expect(page.url()).toContain(`/recordings/${id}`);

  // The recorded website sees the image request, but not where it comes from.
  const image = requests.find(({ url }) => url.endsWith('/missing.png'));
  expect(image).toBeDefined();
  expect(image!.referer ?? '').toBe('');
  expect(pageErrors).toEqual([]);
});

test('a missing part is explained, and the replay continues at the next page', async ({
  page,
  account,
}) => {
  const id = await account.send([
    { seq: 0, events: [...pageAt(0, ['First']), addLine(500, 'one')] },
    { seq: 3, events: [...pageAt(6000, ['Third']), addLine(7000, 'after')] },
    // T16: this one arrives last, although it belongs before number 3.
    { seq: 2, events: [addLine(3000, 'lost')] },
  ]);
  await openRecording(page, id);
  await expect(page.getByText(/One part is missing/)).toBeVisible();
  await position(page).press('End');
  await expect(recorded(page).locator('body')).toContainText('Third');
  await expect(recorded(page).locator('.line')).toHaveText(['after']);
});

test('a damaged file and an expired link do not stop the replay', async ({ page, account }) => {
  const id = await account.send([
    { events: [...pageAt(0, ['First']), addLine(500, 'one')] },
    { events: [addLine(1000, 'two')] },
    { events: [...pageAt(2000, ['Second']), addLine(2500, 'three')] },
  ]);
  let refused = 0;
  await page.route(/\/0\.json\.gz/, async (route) => {
    refused += 1;
    if (refused === 1) await route.fulfill({ status: 403 });
    else await route.continue();
  });
  await page.route(/\/1\.json\.gz/, (route) =>
    route.fulfill({
      status: 200,
      body: 'this is not gzip',
      headers: { 'Access-Control-Allow-Origin': '*' },
    }),
  );
  await openRecording(page, id);
  expect(refused).toBe(2);
  await expect(page.getByText(/One part is missing/)).toBeVisible();
  await position(page).press('End');
  await expect(recorded(page).locator('.line')).toHaveText(['three']);
});

const nonsense: [string, Event[]][] = [
  [
    'pages without content',
    [
      { type: 4, timestamp: START, data: { href: '', width: 100, height: 100 } },
      { type: 2, timestamp: START, data: { node: null } },
      { type: 3, timestamp: START + 100, data: { source: 0 } },
    ],
  ],
  [
    'events without data',
    [
      { type: 4, timestamp: START, data: null },
      { type: 2, timestamp: START, data: null },
      { type: 3, timestamp: START + 5, data: null },
      { type: 19, timestamp: START + 9, data: 'x' },
    ],
  ],
  [
    'changes to elements that do not exist',
    [
      ...pageAt(0, ['Fine']),
      {
        type: 3,
        timestamp: START + 50,
        data: { source: 0, adds: 5, removes: {}, texts: null, attributes: 1 },
      },
      { type: 3, timestamp: START + 60, data: { source: 2, type: 2, id: 9999, x: 'a', y: {} } },
      { type: 3, timestamp: START + 70, data: { source: 5, id: -1, text: {} } },
      addLine(100, 'end'),
    ],
  ],
];
for (const [name, events] of nonsense) {
  test(`nonsense does not break the dashboard: ${name}`, async ({ page, account }) => {
    const id = await account.send([
      { events: [...events, consoleMessage(120, 'warn', 'still here')] },
    ]);
    await openRecording(page, id);
    await expect(page.getByRole('button', { name: /still here/ })).toBeVisible();
    const play = page.getByRole('button', { name: 'Play' });
    if (await play.isVisible()) await play.click();
    await page.waitForTimeout(400);
    // The page is alive: its links still work.
    await page.getByRole('link', { name: 'All recordings' }).click();
    await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
  });
}

test('everything works with the keyboard, and it never enters the recorded page', async ({
  page,
  account,
}) => {
  const id = await account.send([
    {
      events: [
        ...pageAt(0, [element('input', { id: 'trap' }), element('button', {}, ['Trap'])]),
        consoleMessage(2000, 'warn', 'low stock'),
        addLine(4000, 'end'),
      ],
    },
  ]);
  await openRecording(page, id);
  await expect(recorded(page).locator('#trap')).toBeVisible();

  const visited: string[] = [];
  await page.getByRole('link', { name: 'All recordings' }).focus();
  for (let step = 0; step < 8; step++) {
    await page.keyboard.press('Tab');
    visited.push(
      await page.evaluate(() => {
        const active = document.activeElement!;
        return active.getAttribute('aria-label') ?? active.tagName + (active.textContent ?? '');
      }),
    );
  }
  expect(visited.join()).not.toMatch(/IFRAME|Trap/);
  expect(visited.slice(0, 3)).toEqual(['BUTTONShare', 'Position', 'Play']);

  await position(page).focus();
  await page.keyboard.press('ArrowRight');
  expect(await seconds(page)).toBe(1);
  await page.keyboard.press('ArrowLeft');
  expect(await seconds(page)).toBe(0);
  await page.getByRole('button', { name: /low stock/ }).focus();
  await page.keyboard.press('Enter');
  expect(await seconds(page)).toBe(2);
  await expect(page.getByRole('button', { name: /low stock/ })).toHaveAttribute(
    'aria-current',
    'true',
  );
});

test('quiet parts are skipped, unless that is switched off', async ({ page, account }) => {
  const click: Event = {
    type: 3,
    timestamp: START + 100,
    data: { source: 2, type: 2, id: 10, x: 5, y: 5 },
  };
  const id = await account.send([
    {
      events: [
        ...pageAt(0, ['Start']),
        click,
        { ...click, timestamp: START + 60_000 },
        addLine(60_100, 'end'),
      ],
    },
  ]);
  await openRecording(page, id);
  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByText('Skipped 0:57')).toBeVisible();
  await page.getByRole('button', { name: 'Replay' }).waitFor();

  await page.getByLabel('Skip quiet parts').uncheck();
  await page.getByRole('button', { name: 'Replay' }).click();
  await page.waitForTimeout(1500);
  expect(await seconds(page)).toBeLessThan(3);

  // Switching it on in the middle of a quiet part works at once.
  await page.getByLabel('Skip quiet parts').check();
  await page.getByRole('button', { name: 'Replay' }).waitFor();
});

test('a stranger cannot open a recording', async ({ page, account, browser }) => {
  const id = await account.send([{ events: pageAt(0, ['Private shop']) }]);
  const context = await browser.newContext();
  const stranger = await context.newPage();
  await logIn(stranger);
  await stranger.goto(`/recordings/${id}`);
  await expect(stranger.getByRole('heading', { name: 'Recording not found' })).toBeVisible();
  await context.close();
  await openRecording(page, id);
});

test('T12: someone without an account watches a shared recording until it is stopped', async ({
  page,
  account,
  browser,
}) => {
  const id = await account.send([
    { events: pageAt(START, ['First']) },
    { events: [...pageAt(START + 5000, ['Second']), consoleMessage(START + 9000, 'warn', 'low')] },
  ]);
  await openRecording(page, id);
  await page.getByRole('button', { name: 'Share' }).click();
  await page.getByRole('button', { name: 'Create link' }).click();
  const link = await page.getByLabel('Link', { exact: true }).inputValue();
  const secret = link.split('#')[1]!;
  expect(secret).toHaveLength(43);

  const context = await browser.newContext();
  const visitor = await context.newPage();
  const requests: string[] = [];
  context.on('request', (request) => requests.push(request.url()));
  await visitor.goto(link);
  await expect(recorded(visitor).locator('body')).toHaveText('First');
  await expect(visitor.getByRole('region', { name: 'What happened' })).toContainText('low');
  await position(visitor).press('End');
  await expect(recorded(visitor).locator('body')).toHaveText('Second');

  // Nothing leads into the dashboard, no login is tried, and no address contains the secret.
  await expect(visitor.getByRole('link')).toHaveCount(0);
  await expect(visitor.getByRole('button', { name: 'Share' })).toHaveCount(0);
  expect(requests.some((url) => url.startsWith(`${apiUrl}/api/shared`))).toBe(true);
  expect(requests.filter((url) => url.includes('/auth/'))).toEqual([]);
  expect(requests.filter((url) => url.includes(secret))).toEqual([]);

  // A link to a moment works for visitors too.
  await visitor.goto('about:blank');
  await visitor.goto(link.replace('#', '?t=6#'));
  await expect(recorded(visitor).locator('body')).toHaveText('Second');
  expect(await seconds(visitor)).toBeGreaterThanOrEqual(6);

  await page.getByRole('button', { name: 'Stop sharing' }).click();
  await page.getByRole('button', { name: 'Stop sharing now' }).click();
  await expect(page.getByRole('button', { name: 'Create link' })).toBeVisible();
  await visitor.reload();
  await expect(visitor.getByRole('heading', { name: 'This link no longer works' })).toBeVisible();
  await context.close();
});

test('T14: deleting a recording and a project removes the files from S3', async ({
  page,
  account,
}) => {
  const { projectId } = account;
  const [first, second] = [
    await account.send([{ events: pageAt(START, ['First']) }]),
    await account.send([{ events: pageAt(START, ['Second']) }]),
  ];
  expect(await account.files()).toHaveLength(2);

  await openRecording(page, first);
  await page.getByRole('button', { name: 'Delete recording' }).click();
  await page.getByRole('button', { name: 'Delete it now' }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${projectId}/recordings$`));
  await expect(page.getByRole('link', { name: shopName })).toHaveCount(1);
  await expect
    .poll(account.files, { timeout: 10_000 })
    .toEqual([`projects/${projectId}/sessions/${second}/0.json.gz`]);
  await page.goto(`/recordings/${first}`);
  await expect(page.getByRole('heading', { name: 'Recording not found' })).toBeVisible();

  await page.goto(`/projects/${projectId}/settings`);
  await page.getByLabel('Type “Shop” to confirm').fill('Shop');
  await page.getByRole('button', { name: 'Delete project' }).click();
  await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Shop' })).toHaveCount(0);
  await expect.poll(account.files, { timeout: 10_000 }).toEqual([]);
});

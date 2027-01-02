import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { consoleMessage, element, expect, pageAt, START, test } from './fixtures.ts';

const error = {
  type: 'TypeError',
  message: "Cannot read properties of undefined (reading 'total')",
  stack: 'at pay (https://shop.test/checkout.js:48:21)',
  at: START + 5000,
};

/** Contrast, names of buttons, order of headings and more, as WCAG 2.2 AA asks for. */
async function check(page: Page, name: string) {
  const { violations } = await new AxeBuilder({ page })
    // The recorded page belongs to someone else.
    .exclude('[data-testid=stage]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  const problems = violations.flatMap(({ id, nodes }) =>
    nodes.map((node) => `${name}: ${id} at ${node.target.join(' ')} ${node.failureSummary}`),
  );
  expect(problems).toEqual([]);
  // Nothing may make a page wider than the screen.
  const tooWide = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect([name, tooWide]).toEqual([name, 0]);
}

for (const colorScheme of ['light', 'dark'] as const) {
  for (const width of [1440, 375]) {
    test(`every page is readable and fits: ${colorScheme}, ${width} px`, async ({
      browser,
      page,
      account,
    }) => {
      test.setTimeout(60_000);
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width, height: 900 });
      const button = element('button', {}, ['Pay now']) as { id: number };
      const events = [
        ...pageAt(0, [element('h1', {}, ['Checkout']), button]),
        consoleMessage(2000, 'warn', 'Price list is empty'),
        {
          type: 3,
          timestamp: START + 4900,
          data: { source: 2, type: 2, id: button.id, x: 9, y: 9 },
        },
        consoleMessage(9000, 'warn', 'end'),
      ];
      const network = [
        {
          method: 'POST',
          url: 'https://shop.test/api/orders',
          status: 500,
          ms: 1200,
          at: START + 6000,
        },
      ];
      const id = await account.send([{ events, errors: [error], network }]);
      const project = `/projects/${account.projectId}`;

      await page.goto(`${project}/errors`);
      await expect(async () => {
        await page.getByRole('button', { name: 'Refresh' }).click();
        await expect(page.getByRole('link', { name: /Cannot read/ })).toBeVisible({ timeout: 500 });
      }).toPass({ timeout: 10_000 });
      await check(page, 'errors');

      await page.getByRole('link', { name: /Cannot read/ }).click();
      await page.getByRole('heading', { name: 'Where in the code' }).waitFor();
      await check(page, 'error');

      await page.goto(project);
      await page.getByRole('heading', { name: 'One new error since yesterday' }).waitFor();
      await page
        .getByRole('region', { name: 'Latest recordings' })
        .getByRole('link')
        .nth(1)
        .waitFor();
      await check(page, 'overview');

      await page.goto(`${project}/recordings`);
      await page.getByRole('listitem').first().waitFor();
      await check(page, 'recordings');

      await page.goto(`/recordings/${id}`);
      await page.getByRole('region', { name: 'What happened' }).waitFor();
      await page.getByRole('button', { name: 'Share' }).click();
      await page.getByRole('button', { name: 'Create link' }).click();
      const link = await page.getByLabel('Link', { exact: true }).inputValue();
      await page.getByRole('button', { name: 'Delete recording' }).click();
      await check(page, 'recording');

      await page.goto(`${project}/settings`);
      await page.getByRole('heading', { name: 'Delete project' }).waitFor();
      await check(page, 'settings');

      await page.goto('/');
      await page.getByRole('link', { name: 'Shop' }).waitFor();
      await check(page, 'projects');

      await page.goto('/account');
      await page.getByRole('heading', { name: 'Change password' }).waitFor();
      await check(page, 'account');

      const context = await browser.newContext({ colorScheme, viewport: { width, height: 900 } });
      const visitor = await context.newPage();
      for (const [name, address, heading] of [
        ['landing', '/', /^Stop guessing/],
        ['login', '/login', 'Log in'],
        ['register', '/register', 'Create an account'],
        ['forgot password', '/forgot-password', 'Forgot your password?'],
        ['new password', '/new-password#x', 'Choose a password'],
        ['status', '/status', 'Status'],
        ['shared', link, /localhost/],
        ['ended link', '/shared#nothing', 'This link no longer works'],
      ] as const) {
        await visitor.goto('about:blank');
        await visitor.goto(address);
        await visitor.getByRole('heading', { level: 1, name: heading }).waitFor();
        if (name === 'shared') {
          await visitor.getByRole('region', { name: 'What happened' }).waitFor();
        }
        await check(visitor, name);
      }
      await context.close();
    });
  }
}

test('the chosen theme wins over the computer, without a flash after a reload', async ({
  page,
  account,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(`/projects/${account.projectId}/settings`);
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(await background()).toBe('rgb(255, 255, 255)');
  await page.getByLabel('Theme').selectOption('Dark');
  expect(await background()).toBe('rgb(22, 24, 29)');
  // Set by theme.js, before the app itself is even loaded.
  await page.route('**/assets/*.js', (route) => route.abort());
  await page.reload({ waitUntil: 'domcontentloaded' });
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
});

test('on a phone, the menu opens, leads on, and closes by itself', async ({ page, account }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto(`/projects/${account.projectId}/settings`);
  const errors = page.getByRole('link', { name: 'Errors' });
  await expect(errors).toBeHidden();
  await page.getByRole('button', { name: 'Menu' }).click();
  await errors.click();
  await expect(page.getByRole('heading', { name: 'Errors', level: 1 })).toBeVisible();
  await expect(errors).toBeHidden();
});

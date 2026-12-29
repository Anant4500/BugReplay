import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { apiUrl, dashboardUrl, demoShopUrl } from './env.ts';

const recorded = (page: Page) => page.frameLocator('[data-testid=stage] iframe');
const agree = (page: Page) => page.getByRole('button', { name: 'Yes, record my visit' }).click();
const watch = (page: Page) => page.getByRole('button', { name: 'Watch your replay' }).click();
const events = (page: Page) => page.getByRole('region', { name: 'What happened' });

async function addShoe(page: Page) {
  await page.getByRole('link', { name: /Dockside runner/ }).click();
  await page.getByRole('button', { name: '42', exact: true }).click();
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await page.getByRole('heading', { name: 'Checkout' }).waitFor();
}

test('a stranger breaks the shop with a coupon and watches their own replay', async ({ page }) => {
  const addresses: string[] = [];
  page.on('request', (request) => addresses.push(request.url()));
  await page.goto('/');
  await page.getByRole('link', { name: 'Break the demo shop' }).click();
  await agree(page);
  await addShoe(page);
  await page.getByLabel('Email', { exact: true }).fill('secret-visitor@example.com');
  await page.getByLabel('Coupon').fill('SUMMER20');
  await page.getByRole('button', { name: 'Use', exact: true }).click();
  await expect(page.getByText('€undefined')).toBeVisible();
  await page.getByRole('button', { name: 'Pay now' }).click();
  await watch(page);

  // From the click to the replay, without a login.
  await expect(page).toHaveURL(new RegExp(`^${dashboardUrl}/shared\\?at=`));
  // This test is faster than any person, so two seconds before the bug is still the shoe page.
  await page.getByLabel('Position').press('End');
  await expect(recorded(page).getByText('€undefined')).toBeVisible();
  await expect(events(page)).toContainText('Clicked “Pay now”');
  const error = page.getByRole('button', { name: /TypeError.*toFixed/ });
  await expect(error).toContainText('coupons');
  await expect(events(page)).toContainText('This coupon has no discount');
  await expect(events(page)).toContainText('Opened /shoe/');

  // What was typed is hidden, in the replay and in everything that was sent.
  await expect(recorded(page).getByLabel('Email', { exact: true })).toHaveValue('****');
  expect(await page.content()).not.toContain('secret-visitor');
  expect(addresses.join()).not.toContain('secret-visitor');
  expect(addresses.filter((url) => url.includes('/auth/')).length).toBeLessThanOrEqual(1);

  // "Back" leads to the shop, and not to the page in between.
  await page.goBack();
  await expect(page).toHaveURL(`${demoShopUrl}/checkout/`);
});

test('size 45 does nothing, and the replay says why', async ({ page }) => {
  await page.goto(demoShopUrl);
  await agree(page);
  await page.getByRole('link', { name: /Breakwater boot/ }).click();
  const size = page.getByRole('button', { name: '45' });
  await size.click();
  await expect(size).toHaveAttribute('aria-pressed', 'false');
  await watch(page);
  await expect(page.getByRole('button', { name: /TypeError.*pairs/ })).toContainText('sizes');
  await expect(events(page)).toContainText('Clicked “45”');
});

test('the newsletter fails, and the replay shows the request', async ({ page }) => {
  await page.goto(demoShopUrl);
  await agree(page);
  await page.getByLabel(/letters about the sea/).fill('someone@example.com');
  await page.getByRole('button', { name: 'Subscribe' }).click();
  await expect(page.getByRole('alert')).toContainText('Something went wrong');
  await watch(page);
  await expect(page.getByRole('button', { name: /POST .*newsletter.*404 Failed/ })).toBeVisible();
});

test('after "No thanks", nothing is recorded or even downloaded', async ({ page }) => {
  const addresses: string[] = [];
  page.on('request', (request) => addresses.push(request.url()));
  await page.goto(demoShopUrl);
  await page.getByRole('button', { name: 'No thanks' }).click();
  await page.getByRole('link', { name: /Dockside runner/ }).click();
  await page.getByRole('button', { name: '45' }).click();
  await expect(page.getByText('This visit is not recorded')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Watch your replay' })).toHaveCount(0);
  expect(addresses.filter((url) => url.startsWith(apiUrl) || url.includes('sdk'))).toEqual([]);

  // Changing one's mind works too.
  await page.getByRole('button', { name: 'Record my visit' }).click();
  await page.getByRole('button', { name: '45' }).click();
  await watch(page);
  await expect(page.getByRole('button', { name: /TypeError.*pairs/ })).toBeVisible();
});

test('without a bug, shopping works to the end', async ({ page }) => {
  await page.goto(demoShopUrl);
  await page.getByRole('button', { name: 'No thanks' }).click();
  await addShoe(page);
  await page.getByLabel('Coupon').fill('harbour5');
  await page.getByRole('button', { name: 'Use', exact: true }).click();
  // 5 % less than 89.00 + 4.90.
  await expect(page.getByText('€89.20')).toBeVisible();
  await page.getByRole('button', { name: 'Pay now' }).click();
  await expect(page.getByText('You would have paid €89.20')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Cart (0)' })).toHaveCount(0);
});

test('when BugReplay is down, the shop still works and says that there is no replay', async ({
  page,
}) => {
  await page.route(`${apiUrl}/**`, (route) => route.abort());
  await page.goto(demoShopUrl);
  await agree(page);
  await page.getByRole('link', { name: /Dockside runner/ }).click();
  await page.getByRole('button', { name: '45' }).click();
  await watch(page);
  await expect(page.getByText('Your replay could not be sent')).toBeVisible({ timeout: 12_000 });
  await page.getByRole('button', { name: 'Keep shopping' }).click();
  await page.getByRole('button', { name: '42' }).click();
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByRole('heading', { name: 'Checkout' })).toBeVisible();
});

test('nobody can open the recording of another visit or project', async ({ page }) => {
  for (const id of ['00000000-0000-4000-8000-000000000000', 'nonsense', '']) {
    await page.goto('about:blank');
    await page.goto(`/demo#${id}`);
    await expect(
      page.getByRole('heading', { name: 'There is no replay of this visit' }),
    ).toBeVisible();
  }
});

for (const width of [1280, 375]) {
  test(`the shop is readable and fits: ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const check = async (name: string) => {
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
        .analyze();
      const problems = violations.flatMap(({ id, nodes }) =>
        nodes.map((node) => `${name}: ${id} at ${node.target.join(' ')}`),
      );
      expect(problems).toEqual([]);
      const tooWide = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect([name, tooWide]).toEqual([name, 0]);
    };
    await page.goto(demoShopUrl);
    await page.getByRole('heading', { level: 1 }).waitFor();
    await check('list');
    await agree(page);
    await page.getByRole('link', { name: /Ferry loafer/ }).click();
    await page.getByRole('button', { name: '45' }).click();
    await check('shoe with a bug');
    await page.getByRole('button', { name: 'Keep shopping' }).click();
    await page.getByRole('button', { name: '42' }).click();
    await page.getByRole('button', { name: 'Add to cart' }).click();
    await page.getByRole('heading', { name: 'Checkout' }).waitFor();
    await check('checkout');
  });
}

test('recording starts on the page where the visitor agrees, and arrives while it is open', async ({
  page,
}) => {
  await page.goto(demoShopUrl);
  // Not when the page closes: that way works even if the normal one is broken.
  const first = page.waitForResponse((reply) => reply.url().includes('/ingest/v1/batch?'), {
    timeout: 4000,
  });
  await agree(page);
  expect((await first).status()).toBe(202);
  expect((await first).url()).toContain('gzip=1');
});

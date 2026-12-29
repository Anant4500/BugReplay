import { expect, test, type Page } from '@playwright/test';

/** Asks from inside the page, because only browsers know addresses that end in ".localhost". */
const ask = (page: Page, path: string, body?: object) =>
  page.evaluate(
    async ([address, data]) => {
      const reply = await fetch(address, {
        ...(data && {
          method: 'POST',
          body: JSON.stringify(data),
          headers: { 'Content-Type': 'application/json' },
        }),
      });
      return {
        status: reply.status,
        headers: Object.fromEntries(reply.headers),
        text: await reply.text(),
      };
    },
    [path, body] as const,
  );

test('every service is running, and answers have safe headers', async ({ page }) => {
  await page.goto('/');
  const health = await ask(page, '/health');
  expect(JSON.parse(health.text)).toEqual({
    status: 'ok',
    checks: { database: 'up', redis: 'up', storage: 'up' },
  });
  const { headers } = await ask(page, '/');
  expect(headers['content-security-policy']).toContain("script-src 'self'");
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers).not.toHaveProperty('server');
  // An unknown file is missing, and not the start page with a wrong type.
  expect((await ask(page, '/assets/missing.js')).status).toBe(404);
});

test('a stranger cannot create an account', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Create account' })).toHaveCount(0);
  const stranger = { email: 'stranger@example.com', password: 'a long password' };
  expect((await ask(page, '/api/auth/register', stranger)).status).toBe(403);
});

test('a stranger breaks the demo shop and watches their own replay', async ({ page }) => {
  const blocked: string[] = [];
  page.on('console', (message) => {
    if (message.text().includes('Content Security Policy')) blocked.push(message.text());
  });
  await page.goto('/');
  await page.getByRole('link', { name: 'Break the demo shop' }).click();
  await page.getByRole('button', { name: 'Yes, record my visit' }).click();
  await page.getByRole('link', { name: /Dockside runner/ }).click();
  await page.getByRole('button', { name: '45' }).click();
  await page.getByRole('button', { name: 'Watch your replay' }).click();

  await expect(page.getByRole('button', { name: /TypeError.*pairs/ })).toContainText('sizes');
  const replay = page.frameLocator('[data-testid=stage] iframe');
  await page.getByLabel('Position').press('End');
  await expect(replay.getByRole('heading', { name: 'Dockside runner' })).toBeVisible();
  // The shop's own style and font are part of the replay.
  const color = await replay
    .getByRole('button', { name: 'Add to cart' })
    .evaluate((button) => getComputedStyle(button).backgroundColor);
  expect(color).toBe('rgb(31, 77, 64)');
  expect(blocked).toEqual([]);
});

import { expect, inbox, logIn, test } from './fixtures.ts';

const password = 'chosen after the email';

test('a forgotten password is replaced with a link from a real email, and other devices are logged out', async ({
  browser,
  page,
}) => {
  const email = await logIn(page, 'email');

  const phone = await (await browser.newContext()).newPage();
  await phone.goto('/login');
  await phone.getByRole('link', { name: 'Forgot your password?' }).click();
  // Both pages have a field for the email.
  await phone.getByRole('heading', { name: 'Forgot your password?' }).waitFor();
  await phone.getByLabel('Email').fill(email);
  await phone.getByRole('button', { name: 'Send the link' }).click();
  await expect(phone.getByRole('status')).toContainText('an email with a link is on its way');

  await expect.poll(async () => (await inbox(email)).length, { timeout: 10_000 }).toBe(1);
  const [message] = await inbox(email);
  expect(message!.subject).toBe('Choose a new password for BugReplay');
  const link = /href="([^"]+)"/.exec(message!.html)![1]!;

  await phone.goto(link);
  await phone.getByLabel('New password').fill(password);
  await phone.getByRole('button', { name: 'Save and log in' }).click();
  await phone.getByRole('heading', { name: 'Projects' }).waitFor();

  // The first device must log in again, and only the new password works.
  await page.reload();
  await page.getByRole('link', { name: 'Log in' }).first().click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('only for this test');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('alert')).toHaveText('The email or password is wrong');
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByRole('heading', { name: 'Projects' }).waitFor();

  // The link works once.
  await phone.goto('about:blank');
  await phone.goto(link);
  await phone.getByLabel('New password').fill('another long password');
  await phone.getByRole('button', { name: 'Save and log in' }).click();
  await expect(phone.getByRole('alert')).toContainText('This link no longer works');
  await phone.context().close();
});

test('the password is changed on the account page, and this device stays logged in', async ({
  page,
}) => {
  const email = await logIn(page, 'email');
  await page.getByRole('link', { name: `Account of ${email}` }).click();
  await page.getByLabel('Current password').fill('only for this test');
  await page.getByLabel('New password').fill(password);
  await page.getByRole('button', { name: 'Change password' }).click();
  await page.getByText('Your password was changed.').waitFor();
  // A reload uses the new cookie.
  await page.reload();
  await page.getByRole('heading', { name: 'Account', exact: true }).waitFor();
});

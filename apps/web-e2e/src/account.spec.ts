import type { Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { codeIn, linkIn, mailTo } from './support/mailbox.js';
import { expect, open, test, SEEDED_PASSWORD } from './support/test.js';
import { type Locale, TEXTS } from './support/texts.js';

const newAddress = (): string => `e2e-${randomUUID()}@example.com`;

async function signIn(
  page: Page,
  locale: Locale,
  email: string,
  password = SEEDED_PASSWORD,
): Promise<void> {
  const texts = TEXTS[locale];
  await open(page, `/${locale}/sign-in`);
  await page.getByLabel(texts.fields.email).fill(email);
  await page.getByLabel(texts.fields.password, { exact: true }).fill(password);
  await page.getByRole('main').getByRole('button', { name: texts.signIn.submit }).click();
}

for (const locale of ['fr', 'ar'] satisfies Locale[]) {
  const texts = TEXTS[locale];

  test(`an account in ${locale}, from its first day to a forgotten password`, async ({
    page,
    request,
    hasMail,
  }) => {
    // Needs a store with mail.
    test.skip(!hasMail, 'this store sends no mail');
    test.setTimeout(90_000);
    const email = newAddress();
    const main = page.getByRole('main');

    await test.step('sign up', async () => {
      await open(page, `/${locale}/register`);
      await page.getByLabel(texts.fields.name).fill('Amina Ben Salah');
      await page.getByLabel(texts.fields.email).fill(email);
      await page.getByLabel(texts.fields.password, { exact: true }).fill('short');
      // By Enter: the message that appears moves the button from under a click.
      await page.getByLabel(texts.fields.email).press('Enter');
      await expect(page.getByLabel(texts.fields.password, { exact: true })).toBeFocused();
      await page.getByLabel(texts.fields.password, { exact: true }).fill('correct-horse-lantern');
      await main.getByRole('button', { name: texts.register.submit }).click();
      await expect(main.getByRole('status')).toContainText(email);
    });

    await test.step('confirm the address', async () => {
      await open(page, linkIn(await mailTo(request, email)));
      await expect(page).toHaveURL(`/${locale}/confirm-email`);
      await expect(page.getByText(texts.confirm.done)).toBeVisible();
    });

    await test.step('sign in, on the way to the account', async () => {
      await open(page, `/${locale}/account`);
      await expect(page).toHaveURL(/sign-in\?returnTo=/);
      await page.getByLabel(texts.fields.email).fill(email);
      await page.getByLabel(texts.fields.password, { exact: true }).fill('not-the-password');
      await main.getByRole('button', { name: texts.signIn.submit }).click();
      await expect(page.getByRole('alert')).toHaveText(texts.problems.invalid_credentials);
      await page.getByLabel(texts.fields.password, { exact: true }).fill('correct-horse-lantern');
      await main.getByRole('button', { name: texts.signIn.submit }).click();
      await expect(page).toHaveURL(`/${locale}/account`);
    });

    await test.step('change the profile', async () => {
      await page.getByLabel(texts.fields.name).fill('Amina Trabelsi');
      await page.getByLabel(texts.fields.phone).fill('+216 12 345 678');
      await main.getByRole('button', { name: texts.common.save }).click();
      await expect(page.getByText(texts.common.saved)).toBeVisible();
      await expect(page.getByRole('banner')).toContainText('Amina Trabelsi');
      await page.reload();
      await expect(page.getByLabel(texts.fields.phone)).toHaveValue('+21612345678');
    });

    await test.step('the server knows who it is', async () => {
      const response = await page.request.get(`/${locale}`);
      expect(await response.text()).toContain('Amina Trabelsi');
      expect(response.headers()['cache-control']).toBe('private, no-store');
      const activity = await (await page.request.get(`/${locale}/account/activity`)).text();
      expect(activity).toContain(texts.activity.events.sign_in_failed);
    });

    await test.step('see what happened', async () => {
      await main.getByRole('link', { name: texts.account.activity }).click();
      await expect(main.getByRole('table')).toContainText(texts.activity.events.sign_in_failed);
      await main.getByRole('link', { name: texts.account.devices }).click();
      await expect(main.getByText(texts.devices.current)).toBeVisible();
    });

    await test.step('sign out', async () => {
      await page.getByRole('button', { name: 'Amina Trabelsi' }).click();
      await page.getByRole('banner').getByRole('button', { name: texts.header.signOut }).click();
      await expect(
        page.getByRole('banner').getByRole('link', { name: texts.header.signIn }),
      ).toBeVisible();
      await expect(page).toHaveURL(`/${locale}`);
      await page.goto(`/${locale}/account`);
      await expect(page).toHaveURL(/sign-in/);
    });

    await test.step('reset the password', async () => {
      await open(page, `/${locale}/forgot-password`);
      await page.getByLabel(texts.fields.email).fill(email);
      await main.getByRole('button', { name: texts.forgot.submit }).click();
      await expect(main.getByRole('status')).toContainText(email);

      const link = linkIn(await mailTo(request, email, 2));
      await open(page, link);
      await expect(page).toHaveURL(`/${locale}/reset-password`);
      await page.getByLabel(texts.fields.newPassword).fill('another-horse-lantern');
      await main.getByRole('button', { name: texts.reset.submit }).click();
      await expect(page.getByText(texts.reset.done)).toBeVisible();

      await signIn(page, locale, email, 'another-horse-lantern');
      await expect(page.getByRole('banner')).toContainText('Amina Trabelsi');

      await open(page, link);
      await page.getByLabel(texts.fields.newPassword).fill('a-third-horse-lantern');
      await main.getByRole('button', { name: texts.reset.submit }).click();
      await expect(page.getByRole('heading', { name: texts.confirm.badLink })).toBeVisible();
    });

    await test.step('take the data and leave', async () => {
      await open(page, `/${locale}/account`);
      const download = page.waitForEvent('download');
      await page.getByRole('link', { name: texts.privacy.download }).click();
      expect((await download).suggestedFilename()).toBe('el-marchi.json');

      await page.getByRole('button', { name: texts.privacy.delete }).click();
      await page.getByRole('button', { name: texts.privacy.deleteForGood }).click();
      await expect(page).toHaveURL(`/${locale}`);
      await expect(page.getByText(texts.privacy.deleted)).toBeVisible();
      await signIn(page, locale, email, 'another-horse-lantern');
      await expect(page.getByRole('alert')).toHaveText(texts.problems.invalid_credentials);
    });
  });
}

test('signing in leads to no other site', async ({ page }) => {
  const texts = TEXTS.en;
  const elsewhere = ['https://evil.example', '//evil.example', '/\\evil.example'];
  for (const address of elsewhere) {
    await page.context().clearCookies();
    await open(page, `/en/sign-in?returnTo=${encodeURIComponent(address)}`);
    await page.getByLabel(texts.fields.email).fill('customer3@seed.example');
    await page.getByLabel(texts.fields.password, { exact: true }).fill(SEEDED_PASSWORD);
    await page.getByRole('main').getByRole('button', { name: texts.signIn.submit }).click();
    await expect(page, address).toHaveURL('/en');
  }
});

test('an important change asks for the password first', async ({ page }) => {
  const texts = TEXTS.en;
  await signIn(page, 'en', 'customer3@seed.example');
  await expect(page).toHaveURL('/en');
  await open(page, '/en/account/security');

  // The session is a moment old. The API is made to say that it is older, once per try.
  let sent = 0;
  await page.route('**/api/v1/auth/password', async (route) => {
    sent += 1;
    if (sent === 3) return route.fulfill({ status: 204 });
    const problem = { type: 'about:blank', title: 'Forbidden', status: 403 };
    return route.fulfill({
      status: 403,
      contentType: 'application/problem+json',
      json: { ...problem, code: 'recent_auth_required' },
    });
  });
  const dialog = page.getByRole('dialog', { name: texts.stepUp.title });
  const password = dialog.getByLabel(texts.fields.password);
  const change = page.getByRole('button', { name: texts.security.changePassword });
  await page.getByLabel(texts.fields.newPassword).fill('correct-horse-lantern');

  await change.click();
  await password.fill('half');
  await dialog.getByRole('button', { name: texts.common.close }).click();
  await expect(dialog).toBeHidden();
  expect(sent).toBe(1);

  await change.click();
  await expect(password).toHaveValue('');
  await password.fill('not-the-password');
  await password.press('Enter');
  await expect(dialog.getByRole('alert')).toBeVisible();
  expect(sent).toBe(2);
  await password.fill(SEEDED_PASSWORD);
  await password.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(page.getByText(texts.security.passwordChanged)).toBeVisible();
  expect(sent).toBe(3);
});

test('signing in with a code sent by mail', async ({
  page,
  browser,
  request,
  hasMail,
  visitor,
}) => {
  // Needs a store with mail.
  test.skip(!hasMail, 'this store sends no mail');
  const texts = TEXTS.en;
  const office = await browser.newContext({ extraHTTPHeaders: visitor });
  const admin = await office.newPage();
  await signIn(admin, 'en', 'admin@seed.example');
  await expect(admin.getByRole('banner')).toContainText('Amina Ben Salah');
  const origin = new URL(admin.url()).origin;
  const settings = '/api/v1/settings/security';
  const { twoFactor } = (await (await office.request.get(settings)).json()) as {
    twoFactor: string;
  };
  const offer = (mode: string) =>
    office.request.patch(settings, {
      data: { twoFactor: mode },
      headers: { 'X-CSRF-Protection': '1', Origin: origin },
    });
  expect((await offer('optional')).status()).toBe(200);

  try {
    const email = 'customer1@seed.example';
    await signIn(page, 'en', email);
    await expect(page).toHaveURL('/en');
    await open(page, '/en/account/security');
    const codes = page.getByRole('switch', { name: texts.security.codesLabel });
    if (!(await codes.isChecked())) await codes.click();
    await expect(page.getByText(texts.common.saved)).toBeVisible();

    const mails = await request.get('http://localhost:8025/api/v1/search', {
      params: { query: `to:"${email}"` },
    });
    const { messages_count: before } = (await mails.json()) as { messages_count: number };
    await page.context().clearCookies();
    await signIn(page, 'en', email);
    await page.getByLabel(texts.fields.code).fill('000000');
    await page.getByRole('main').getByRole('button', { name: texts.signIn.submit }).click();
    await expect(page.getByRole('alert')).toHaveText(texts.problems.invalid_code);
    await page.getByRole('button', { name: texts.signIn.resend }).click();
    await expect(page.getByText(/^Try again in \d+ seconds\.$/)).toBeVisible();
    await page
      .getByLabel(texts.fields.code)
      .fill(codeIn(await mailTo(request, email, before + 1)).replace(/^.../, '$& '));
    await page.getByRole('main').getByRole('button', { name: texts.signIn.submit }).click();
    await expect(page).toHaveURL('/en');

    await open(page, '/en/account/security');
    await codes.click();
    await expect(page.getByText(texts.common.saved)).toBeVisible();
  } finally {
    expect((await offer(twoFactor)).status()).toBe(200);
    await office.close();
  }
});

test('ending the session of another device', async ({ page, browser, visitor }) => {
  const texts = TEXTS.en;
  const other = await browser.newContext({
    extraHTTPHeaders: visitor,
    userAgent: 'Mozilla/5.0 (iPad) Safari/604.1',
  });
  const tablet = await other.newPage();
  await signIn(tablet, 'en', 'customer2@seed.example');
  await expect(tablet).toHaveURL('/en');
  await signIn(page, 'en', 'customer2@seed.example');
  await expect(page).toHaveURL('/en');

  await open(page, '/en/account/devices');
  const device = page.getByRole('button', { name: 'Sign out of Safari on iPad' });
  const before = await device.count();
  await device.first().click();
  await expect(page.getByText(texts.devices.signedOut)).toBeVisible();
  await expect(device).toHaveCount(before - 1);

  await page.getByRole('button', { name: texts.devices.everywhere }).click();
  await expect(page).toHaveURL(/\/en\/sign-in/);
  await tablet.goto('/en/account');
  await expect(tablet).toHaveURL(/\/en\/sign-in/);
  await other.close();
});

test('a store without mail says so', async ({ page, hasMail }) => {
  // Needs a store without mail.
  test.skip(hasMail, 'run with E2E_MAIL=off');
  const texts = TEXTS.fr;
  await open(page, '/fr/forgot-password');
  await expect(page.getByText(texts.forgot.noMail)).toBeVisible();
  await expect(page.getByLabel(texts.fields.email)).toHaveCount(0);

  const email = newAddress();
  await open(page, '/fr/register');
  await page.getByLabel(texts.fields.name).fill('Karim');
  await page.getByLabel(texts.fields.email).fill(email);
  await page.getByLabel(texts.fields.password, { exact: true }).fill('correct-horse-lantern');
  await page.getByRole('main').getByRole('button', { name: texts.register.submit }).click();
  await expect(page).toHaveURL('/fr');
  await expect(page.getByRole('banner')).toContainText('Karim');

  await open(page, '/fr/account/security');
  await expect(page.getByText(texts.security.confirmed, { exact: true })).toBeVisible();
  await expect(page.getByRole('switch')).toHaveCount(0);
  await expect(page.getByText(texts.security.noMail)).toBeVisible();
  await expect(page.getByLabel(texts.security.newEmail)).toHaveCount(0);
});

test('a password can be read while it is typed', async ({ page }) => {
  const { fields } = TEXTS.en;
  await open(page, '/en/sign-in');
  const password = page.getByLabel(fields.password, { exact: true });
  await password.fill('correct-horse-lantern');
  await page.getByRole('button', { name: fields.showPassword }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await expect(password).toHaveValue('correct-horse-lantern');
  await page.getByRole('button', { name: fields.hidePassword }).click();
  await expect(password).toHaveAttribute('type', 'password');
});

test('after a session has ended, signing in leads back to the page', async ({ page }) => {
  await signIn(page, 'en', 'customer2@seed.example');
  await expect(page).toHaveURL('/en');
  await open(page, '/en/account/devices');
  await page.context().clearCookies();
  await page.getByRole('link', { name: TEXTS.en.account.activity }).click();
  await expect(page).toHaveURL('/en/sign-in?returnTo=%2Fen%2Faccount%2Factivity');
});

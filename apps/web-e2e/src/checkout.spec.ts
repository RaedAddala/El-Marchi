import type { Locator, Page } from '@playwright/test';
import { faults, overflow } from './support/accessibility.js';
import { expect, open, SEEDED_PASSWORD, test } from './support/test.js';
import { type Locale, TEXTS } from './support/texts.js';

// One after the other: they share a cart.
test.describe.configure({ mode: 'default' });

/** Each browser is somebody else, for the same reason. */
const customer = (): string =>
  `customer${test.info().project.name === 'firefox' ? 5 : 4}@seed.example`;

async function signIn(page: Page, locale: Locale): Promise<void> {
  const { fields, signIn: texts } = TEXTS[locale];
  await page.getByLabel(fields.email).fill(customer());
  await page.getByLabel(fields.password, { exact: true }).fill(SEEDED_PASSWORD);
  await page.getByRole('main').getByRole('button', { name: texts.submit }).click();
}

async function addOnions(page: Page, locale: Locale): Promise<void> {
  await open(page, `/${locale}/products/red-onions-37`);
  await page.getByRole('button', { name: TEXTS[locale].cart.add, exact: true }).click();
  await expect(page.getByRole('status').getByText('Red Onions')).toBeVisible();
}

const amountIn = async (of: Locator): Promise<number> => {
  const text = await of.locator('app-price').first().innerText();
  return Number(text.replace(/\D/g, ''));
};

test('from the cart to the order, signing in on the way, and back out of it', async ({ page }) => {
  const { cart, checkout, order, orders, payment } = TEXTS.en;
  await addOnions(page, 'en');
  await open(page, '/en/cart');
  await page.getByRole('link', { name: cart.checkout }).click();
  await expect(page).toHaveURL(/\/en\/sign-in\?returnTo=/);
  await signIn(page, 'en');

  await expect(page).toHaveURL('/en/checkout');
  await expect(page.getByRole('radio', { name: /Cash on delivery/ })).toBeChecked();
  const summary = page.getByRole('complementary', { name: checkout.summary });
  await expect(summary.getByText('Red Onions')).toBeVisible();
  await expect(summary.getByText(/^Delivery /)).toBeVisible();
  const total = await amountIn(summary.locator('dl'));
  await page.getByRole('button', { name: checkout.place }).click();

  await expect(page.getByText(order.thanks)).toBeVisible();
  await expect(page).toHaveURL(/\/en\/account\/orders\/[\w-]+\?placed=true/);
  expect(await amountIn(page.getByRole('main').locator('dl'))).toBe(total);
  await expect(page.getByText(payment.cash_on_delivery)).toBeVisible();
  await expect(page.getByRole('banner').getByRole('link', { name: 'Cart, empty' })).toBeVisible();
  const heading = await page.getByRole('heading', { level: 2, name: /^Order / }).innerText();

  await page.getByRole('link', { name: orders.all }).click();
  await expect(page.getByRole('link', { name: orders.title, exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await page.getByRole('link', { name: heading }).click();
  await page.getByRole('button', { name: order.cancel }).click();
  await page.getByRole('dialog').getByRole('button', { name: order.cancel }).click();
  await expect(page.getByRole('status').getByText(order.cancelled)).toBeVisible();
  await expect(page.getByText(order.status.cancelled, { exact: true })).toBeVisible();
  await expect(page.getByText(order.paid.cancelled)).toBeVisible();
  await expect(page.getByRole('button', { name: order.cancel })).toHaveCount(0);
});

test('paying on the page of the provider, and waiting for its word', async ({ page }) => {
  test.slow();
  const { checkout, order } = TEXTS.en;
  const buy = async () => {
    await addOnions(page, 'en');
    await open(page, '/en/checkout');
    await page.getByRole('radio', { name: /e-DINAR/ }).check();
    await page.getByRole('button', { name: checkout.place }).click();
    await expect(page.getByRole('heading', { name: 'Gateway' })).toBeVisible();
  };
  const cancel = async () => {
    await page.getByRole('button', { name: order.cancel }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(order.cancelPaidText);
    await dialog.getByRole('button', { name: order.cancel }).click();
    await expect(page.getByRole('status').getByText(order.cancelled)).toBeVisible();
    await expect(page.getByText(order.refundDue)).toBeVisible();
    await expect(page.getByText(order.thanks)).toHaveCount(0);
  };
  await open(page, '/en/sign-in?returnTo=/en/account');
  await signIn(page, 'en');
  await expect(page).toHaveURL('/en/account');

  await buy();
  await page.getByRole('link', { name: 'Pay', exact: true }).click();
  await expect(page).toHaveURL(/\/en\/account\/orders\/[\w-]+\?returned=true$/);
  await expect(page.getByText(order.thanks)).toBeVisible();
  await expect(page.getByText(order.paid.paid, { exact: true })).toBeVisible();
  await cancel();

  await buy();
  const gateway = page.url();
  await page.goBack();
  await expect(page.getByText(order.notPaid).first()).toBeVisible();
  await page.getByRole('button', { name: order.pay }).click();
  await expect(page).toHaveURL(gateway);
  await page.getByRole('link', { name: 'let the store wait' }).click();
  await expect(page.getByText(order.checking)).toBeVisible();
  await expect(page.getByText(order.thanks)).toHaveCount(0);
  // The provider tells the store, and the page finds out by itself.
  await page.request.get(`${gateway}/arrived`);
  await expect(page.getByText(order.thanks)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: order.payAgain })).toHaveCount(0);
  await cancel();
});

test('to an address that is new, and changed and deleted later', async ({ page }) => {
  const { address, checkout, common, fields, fieldErrors } = TEXTS.fr;
  await addOnions(page, 'fr');
  await open(page, '/fr/sign-in?returnTo=/fr/checkout');
  await signIn(page, 'fr');
  await page.getByRole('button', { name: address.add }).click();
  const street = `${Date.now()}, rue de la Kasbah`;
  await page.getByLabel(address.line1).fill(street);
  await page.getByLabel(fields.phone).fill('+216 71 234 567');
  await page.getByRole('button', { name: address.save }).click();
  await expect(page.getByText(fieldErrors.required).first()).toBeVisible();
  await page.getByLabel(address.region).selectOption({ label: 'Tataouine' });
  await page.getByLabel(address.city).fill('Remada');
  await page.getByRole('button', { name: address.save }).click();
  await expect(page.getByRole('radio', { name: new RegExp(street) })).toBeChecked();
  await expect(page.getByText(checkout.zone.country)).toBeVisible();

  await open(page, '/fr/account/addresses');
  const item = page.getByRole('listitem').filter({ hasText: street });
  await item.getByRole('button', { name: address.edit }).click();
  await page.getByLabel(address.city).fill('Dehiba');
  await page.getByRole('button', { name: address.save }).click();
  await expect(page.getByRole('status').getByText(common.saved)).toBeVisible();
  await expect(item).toContainText('Dehiba');
  await item.getByRole('button', { name: address.delete }).click();
  await expect(item).toHaveCount(0);
});

test('an answer that got lost is asked for again, and orders nothing twice', async ({ page }) => {
  const { checkout, problems } = TEXTS.en;
  await addOnions(page, 'en');
  await open(page, '/en/sign-in?returnTo=/en/checkout');
  await signIn(page, 'en');
  const keys: (string | undefined)[] = [];
  await page.route('**/api/v1/me/orders', async (route) => {
    keys.push(route.request().headers()['idempotency-key']);
    if (keys.length === 1) return route.abort();
    return route.fulfill({
      status: 409,
      contentType: 'application/problem+json',
      json: { type: 'about:blank', title: 'Conflict', status: 409, code: 'total_changed' },
    });
  });
  const place = page.getByRole('button', { name: checkout.place });
  await place.click();
  await expect(page.getByText(problems.unreachable)).toBeVisible();
  await place.click();
  await expect(page.getByText(problems.total_changed)).toBeVisible();
  await expect(page).toHaveURL('/en/checkout');
  expect(keys).toEqual([expect.stringMatching(/^[\da-f-]{36}$/), keys[0]]);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`in the ${colorScheme} theme, on a phone`, () => {
    test.use({ colorScheme, viewport: { width: 360, height: 740 } });

    test('the way to an order is accessible, and no wider than the screen', async ({ page }) => {
      const { checkout } = TEXTS.ar;
      await addOnions(page, 'ar');
      await open(page, '/ar/sign-in?returnTo=/ar/checkout');
      await signIn(page, 'ar');
      const isFine = async () => {
        test.slow();
        expect(await faults(page), page.url()).toEqual([]);
        expect(await overflow(page), page.url()).toBe(0);
      };
      await expect(page.getByRole('button', { name: checkout.place })).toBeVisible();
      await isFine();
      await page.getByRole('button', { name: TEXTS.ar.address.add }).click();
      await isFine();
      await page.getByRole('radio', { name: /e-DINAR/ }).check();
      await page.getByRole('button', { name: checkout.place }).click();
      await page.getByRole('link', { name: 'let the store wait' }).click();
      await expect(page.getByText(TEXTS.ar.order.checking)).toBeVisible();
      await isFine();

      await open(page, '/ar/account/orders');
      const { cancel, cancelled } = TEXTS.ar.order;
      const newest = page.getByRole('heading', { level: 3 }).getByRole('link').first();
      await expect(newest).toBeVisible();
      await isFine();
      await newest.click();
      await expect(page.getByRole('button', { name: cancel })).toBeVisible();
      await isFine();
      await page.getByRole('button', { name: cancel }).click();
      await page.getByRole('dialog').getByRole('button', { name: cancel }).click();
      await expect(page.getByRole('status').getByText(cancelled)).toBeVisible();
      await isFine();
      await open(page, '/ar/account/addresses');
      await isFine();
    });
  });
}

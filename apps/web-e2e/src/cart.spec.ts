import type { Page } from '@playwright/test';
import { expect, open, SEEDED_PASSWORD, test } from './support/test.js';
import { TEXTS } from './support/texts.js';

const { cart, product: productTexts } = TEXTS.en;
const linkTo = (page: Page) => page.getByRole('banner').getByRole('link', { name: /^Cart/ });
const named = (text: string, name: string) => text.replace('{name}', name);

test('a guest fills a cart, changes it and finds it again', async ({ page }) => {
  await open(page, '/en/products?q=onion');
  const add = page.getByRole('button', { name: named(cart.addNamed, 'Red Onions') });
  await add.click();
  await expect(linkTo(page)).toHaveAccessibleName('Cart, 1 item');
  await expect(add).toBeFocused();
  await expect(page.getByRole('status').getByText(named(cart.added, 'Red Onions'))).toBeVisible();

  await page.reload();
  await expect(linkTo(page)).toHaveAccessibleName('Cart, 1 item');
  await linkTo(page).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(cart.title);
  const changes: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PATCH') changes.push(request.postData() ?? '');
  });
  const more = page.getByRole('button', { name: named(cart.more, 'Red Onions') });
  for (let click = 0; click < 3; click += 1) await more.click();
  const line = page.getByRole('listitem').filter({ hasText: 'Red Onions' });
  await expect(line.locator('output')).toHaveText('4');
  await expect(linkTo(page)).toHaveAccessibleName('Cart, 4 items');
  await expect(page.getByRole('complementary').getByText(/7\.960/)).toBeVisible();
  expect(changes).toEqual(['{"quantity":4}']);

  await page.getByRole('button', { name: named(cart.remove, 'Red Onions') }).click();
  await expect(page.getByRole('heading', { name: cart.empty })).toBeVisible();
});

test('what the store refuses is taken back, and said', async ({ page }) => {
  await open(page, '/en/products/red-onions-37');
  await page.route('**/api/v1/cart/lines', (route) =>
    route.fulfill({
      status: 409,
      contentType: 'application/problem+json',
      json: {
        type: 'about:blank',
        title: 'Conflict',
        status: 409,
        code: 'not_enough_stock',
        params: { available: 2 },
      },
    }),
  );
  await expect(page.getByText(productTexts.soldBy)).toBeVisible();
  await page.getByRole('button', { name: cart.add, exact: true }).click();
  await expect(page.getByText('There are only 2 left.')).toBeVisible();
  await expect(linkTo(page)).toHaveAccessibleName('Cart, empty');
});

test('the page of a guest with a cart is the same as anybody else’s', async ({ page, request }) => {
  await open(page, '/en/products/red-onions-37');
  await page.getByRole('button', { name: cart.add, exact: true }).click();
  await expect(linkTo(page)).toHaveAccessibleName('Cart, 1 item');
  const cookies = await page.context().cookies();
  const Cookie = cookies.map(({ name, value }) => `${name}=${value}`).join('; ');
  const answer = await request.get('/en/products', { headers: { Cookie } });
  expect(answer.headers()['cache-control']).toContain('public');
  expect(await answer.text()).toContain('Cart, empty');
});

test('what a guest gathered is still there after signing in', async ({ page }) => {
  const { fields, signIn } = TEXTS.en;
  await open(page, '/en/products/red-onions-37');
  await page.getByRole('button', { name: cart.add, exact: true }).click();
  await expect(linkTo(page)).toHaveAccessibleName('Cart, 1 item');
  // The number is there at once; this is the store's answer.
  await expect(page.getByRole('status').getByText(named(cart.added, 'Red Onions'))).toBeVisible();

  await open(page, '/en/sign-in');
  await page.getByLabel(fields.email).fill('customer3@seed.example');
  await page.getByLabel(fields.password, { exact: true }).fill(SEEDED_PASSWORD);
  await page.getByRole('main').getByRole('button', { name: signIn.submit }).click();
  await expect(page).toHaveURL('/en');
  await expect(linkTo(page)).toHaveAccessibleName('Cart, 1 item');

  // The account's own now, and not that of whoever uses this browser next.
  await linkTo(page).click();
  const removed = page.waitForResponse((response) => response.request().method() === 'DELETE');
  await page.getByRole('button', { name: named(cart.remove, 'Red Onions') }).click();
  await expect(page.getByRole('heading', { name: cart.empty })).toBeVisible();
  await removed;
  await page.reload();
  await expect(page.getByRole('heading', { name: cart.empty })).toBeVisible();
});

import type { Page } from '@playwright/test';
import { expect, open, test } from './support/test.js';
import { TEXTS } from './support/texts.js';

const texts = TEXTS.fr;

/** Holds the answers of the API back until the test lets them go. */
async function holdProducts(page: Page): Promise<() => void> {
  let release = (): void => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/v1/products?*', async (route) => {
    await released;
    await route.continue();
  });
  return release;
}

test.describe('before the scripts are there', () => {
  test.use({ javaScriptEnabled: false });

  test('a form keeps what is typed out of the address', async ({ page }) => {
    for (const path of ['/fr/sign-in', '/fr/register', '/fr/reset-password']) {
      await page.goto(path);
      const password = page.locator('input[type=password]');
      await password.fill('typed-too-early');
      await password.press('Enter');
      await page.waitForLoadState();
      expect(new URL(page.url()).search, path).toBe('');
    }
    await page.goto('/fr/forgot-password');
    await expect(page.locator('main form:not([method=post])')).toHaveCount(0);
  });

  test('filters open, and the list can be sorted and narrowed', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('/fr/products?q=onion');
    const from = page.getByLabel(texts.list.priceFrom, { exact: true });
    await expect(from).toBeHidden();
    await page.getByText(texts.list.filters, { exact: true }).click();
    await from.fill('1');
    await page.getByLabel(texts.list.sort).selectOption('priceAsc');
    await page.getByRole('button', { name: texts.list.apply }).click();
    await expect(page).toHaveURL(/\/fr\/products\?q=onion&from=1&to=&seller=&sort=priceAsc$/);
    await expect(page.locator('app-product-card').first()).toBeVisible();
  });
});

test('what was typed before the scripts came is kept', async ({ page }) => {
  let release = (): void => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/main*.js', async (route) => {
    await released;
    await route.continue();
  });
  await page.goto('/fr/sign-in', { waitUntil: 'commit' });
  const email = page.getByLabel(texts.fields.email);
  await email.fill('early@example.com');
  release();
  await page.waitForLoadState('networkidle');
  await expect(email).toHaveValue('early@example.com');
  await page.getByRole('main').getByRole('button', { name: texts.signIn.submit }).click();
  await expect(page.locator('input[type=password]')).toBeFocused();
});

test('a section that fails takes no other with it', async ({ page }) => {
  await open(page, '/fr/products');
  await page.route('**/api/v1/products?*featured=true*', (route) => route.fulfill({ status: 500 }));
  await page.getByRole('banner').getByRole('link').first().click();
  await expect(page.getByRole('heading', { name: texts.home.newest })).toBeVisible();
  await expect(page.locator('app-product-card')).toHaveCount(8);
  await expect(page.getByRole('heading', { name: texts.home.featured })).toBeHidden();
});

test('the way back leads to the same place, with the products at once', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await open(page, '/fr/products');
  await page.evaluate(() => {
    window.scrollTo(0, 1000);
  });
  await page.locator('app-product-card a').nth(9).click();
  await expect(page).toHaveURL(/\/products\/./);
  await holdProducts(page);
  await page.goBack();
  await expect(page.locator('app-product-card')).toHaveCount(24);
  await expect
    .poll(() => page.evaluate(() => Math.abs(window.scrollY - 1000)))
    .toBeLessThanOrEqual(2);
});

test('a page whose file is gone is loaded in full', async ({ page, complaints }) => {
  await open(page, '/fr/sign-in');
  await page.route('**/*.js', (route) => route.abort());
  const loaded = page.waitForRequest(
    (request) => request.isNavigationRequest() && request.url().endsWith('/fr/cart'),
  );
  await page.getByRole('banner').locator('a[href$="/cart"]').click();
  await loaded;
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  complaints.length = 0;
});

test('leaving a page that still loads its files leads on, not back', async ({ page }) => {
  await open(page, '/fr/sign-in');
  await page.route('**/*.js', () => undefined);
  await page.getByRole('banner').locator('a[href$="/cart"]').click();
  await page.unroute('**/*.js');
  await open(page, '/fr/products');
  await expect(page).toHaveURL('/fr/products');
  expect(await page.evaluate(() => sessionStorage.getItem('loaded-anew'))).toBeNull();
});

test('an answer that never comes is given up', async ({ page }) => {
  await open(page, '/fr/sign-in');
  await holdProducts(page);
  await page.getByRole('banner').locator('a[href$="/categories/home"]').click();
  await expect(page.locator('app-skeleton').first()).toBeVisible();
  await expect(page.getByRole('button', { name: texts.common.retry })).toBeVisible({
    timeout: 20_000,
  });
});

test('a menu closes by a click beside it, and by Escape', async ({ page }) => {
  await open(page, '/fr');
  const button = page.getByRole('button', { name: 'Français' });
  const entry = page.getByRole('banner').getByRole('link', { name: 'English' });
  await button.click();
  await expect(entry).toBeVisible();
  // Beside the header's content, where nothing takes the focus.
  await page.mouse.click(5, 30);
  await expect(entry).toBeHidden();

  await button.press('Enter');
  await expect(entry).toBeVisible();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Escape');
  await expect(entry).toBeHidden();
  await expect(button).toBeFocused();
});

test('a page beyond the last one is kept out of search engines', async ({ page }) => {
  await open(page, '/fr/products?page=999');
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', 'noindex');
  await page.getByRole('link', { name: texts.list.firstPage }).click();
  await expect(page).toHaveURL('/fr/products');
  await expect(page.locator('app-product-card')).toHaveCount(24);
});

test('a search that finds too many says so, instead of counting them', async ({ page }) => {
  await page.route('**/api/v1/products?*', async (route) => {
    const response = await route.fetch();
    const found = (await response.json()) as object;
    await route.fulfill({ response, json: { ...found, total: 1000, isTotalCapped: true } });
  });
  await open(page, '/fr');
  await page.getByRole('combobox').fill('a');
  await page.getByRole('combobox').press('Enter');
  await expect(page.locator('output')).toHaveText(/Plus de 1.000 produits/);
});

test('prices typed the wrong way round are understood', async ({ page }) => {
  await open(page, '/fr/products?from=12,5&to=10');
  await expect(page.locator('app-product-card').first()).toBeVisible();
});

test.describe('while new data is on its way', () => {
  test('the list keeps its products from page to page, and says that it is busy', async ({
    page,
  }) => {
    await open(page, '/fr/products');
    const cards = page.locator('app-product-card');
    const first = await cards.first().textContent();
    const release = await holdProducts(page);
    await page.getByRole('link', { name: texts.pages.next }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(page.locator('section[aria-busy=true]')).toBeVisible();
    await expect(cards).toHaveCount(24);
    await expect(page.locator('app-skeleton')).toHaveCount(0);
    release();
    await expect(page.locator('section[aria-busy=false]')).toBeVisible();
    await expect(cards.first()).not.toHaveText(first ?? '');
  });

  test('another department shows none of the old products', async ({ page }) => {
    await open(page, '/fr/products');
    await holdProducts(page);
    await page.getByRole('banner').locator('a[href$="/categories/food"]').click();
    await expect(page.locator('app-skeleton').first()).toBeVisible();
    await expect(page.locator('app-product-card')).toHaveCount(0);
  });

  test('a page that fails says so instead of showing the one before', async ({ page }) => {
    await open(page, '/fr/products');
    await page.route('**/api/v1/products?*', (route) => route.fulfill({ status: 500 }));
    await page.getByRole('link', { name: texts.pages.next }).click();
    await expect(page.getByRole('button', { name: texts.common.retry })).toBeVisible();
    await expect(page.locator('app-product-card')).toHaveCount(0);
  });

  test('another language changes the words and rebuilds nothing', async ({ page }) => {
    await open(page, '/fr/products');
    await page.evaluate(() => {
      const count = (nodes: NodeList): number =>
        [...nodes].filter((node) => node instanceof HTMLElement).length;
      let rebuilt = 0;
      const watch = new MutationObserver((changes) => {
        for (const { removedNodes, target } of changes) {
          if (!(target instanceof HTMLHeadElement)) rebuilt += count(removedNodes);
        }
        document.body.dataset['rebuilt'] = String(rebuilt);
      });
      watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    await page.getByRole('button', { name: 'Français' }).click();
    await page.getByRole('banner').getByRole('link', { name: 'English' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(TEXTS.en.list.everything);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('body')).toHaveAttribute('data-rebuilt', '0');
  });
});

test('the store hears of a fault in the browser', async ({ page, complaints }) => {
  await open(page, '/fr/products?q=secret');
  const sent = page.waitForResponse('**/api/v1/client-errors');
  await page.evaluate(() => {
    setTimeout(() => {
      throw new Error('A part is missing');
    });
  });
  const response = await sent;
  expect(response.status()).toBe(204);
  expect(response.request().postDataJSON()).toMatchObject({
    message: 'A part is missing',
    page: '/fr/products',
  });
  complaints.length = 0;
});

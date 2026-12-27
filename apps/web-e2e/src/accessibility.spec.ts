import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, open, test } from './support/test.js';
import { TEXTS } from './support/texts.js';

const PAGES = [
  '/en',
  '/ar',
  '/fr/categories/home',
  '/ar/products?q=onion',
  '/en/products/red-onions-37',
  '/ar/products/red-onions-37',
  '/ar/products/annibale-colombo-bed-11',
  '/en/nothing',
  '/en/cart',
  '/en/sign-in',
  '/ar/register',
  '/en/forgot-password',
  '/en/gallery',
];

async function faults(page: Page): Promise<unknown[]> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)]);
}

const overflow = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`in the ${colorScheme} theme`, () => {
    test.use({ colorScheme });

    for (const address of PAGES) {
      test(`${address} is accessible`, async ({ page }) => {
        await open(page, address);
        expect(await faults(page)).toEqual([]);
      });
    }
  });
}

test('nothing is wider than a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const address of PAGES.filter((path) => path !== '/en/gallery')) {
    await open(page, address);
    expect(await overflow(page), address).toBe(0);
  }
});

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`a cart with something in it, in the ${colorScheme} theme`, () => {
    test.use({ colorScheme, viewport: { width: 360, height: 740 } });

    test('is accessible, and no wider than a phone', async ({ page }) => {
      await open(page, '/ar/products/red-onions-37');
      await page.getByRole('button', { name: TEXTS.ar.cart.add, exact: true }).click();
      await expect(page.getByRole('status').getByText('Red Onions')).toBeVisible();
      await open(page, '/ar/cart');
      await expect(page.locator('output')).toBeVisible();
      expect(await faults(page)).toEqual([]);
      expect(await overflow(page)).toBe(0);
    });
  });
}

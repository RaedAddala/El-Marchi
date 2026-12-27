import { AxeBuilder } from '@axe-core/playwright';
import { expect, open, test } from './support/test.js';

const PAGES = [
  '/en',
  '/ar',
  '/fr/categories/home',
  '/ar/products?q=onion',
  '/en/products/red-onions-37',
  '/ar/products/red-onions-37',
  '/en/nothing',
  '/en/sign-in',
  '/ar/register',
  '/en/forgot-password',
  '/en/gallery',
];

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`in the ${colorScheme} theme`, () => {
    test.use({ colorScheme });

    for (const address of PAGES) {
      test(`${address} is accessible`, async ({ page }) => {
        await open(page, address);
        const { violations } = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
          .analyze();
        const found = violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)]);
        expect(found).toEqual([]);
      });
    }
  });
}

test('nothing is wider than a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const address of PAGES.filter((path) => path !== '/en/gallery')) {
    await open(page, address);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, address).toBe(0);
  }
});

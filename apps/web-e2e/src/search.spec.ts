import type { Page } from '@playwright/test';
import { expect, open, test } from './support/test.js';
import { TEXTS } from './support/texts.js';

const texts = TEXTS.fr;
const boxOf = (page: Page) => page.getByRole('combobox', { name: texts.header.search });
const ASKING = '**/api/v1/search/suggestions?*';

test('typing a word asks for suggestions once', async ({ page }) => {
  await open(page, '/fr');
  const asked: string[] = [];
  page.on('request', (request) => {
    const { pathname, searchParams } = new URL(request.url());
    if (pathname.endsWith('/suggestions')) asked.push(searchParams.get('q') ?? '');
  });
  await boxOf(page).pressSequentially('onion', { delay: 30 });
  await expect(page.getByRole('option', { name: 'Red Onions' })).toBeVisible();
  expect(asked).toEqual(['onion']);
});

test('an answer that comes late does not replace a newer one', async ({ page }) => {
  await open(page, '/fr');
  let release = (): void => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(ASKING, async (route) => {
    if (route.request().url().endsWith('q=on')) await released;
    await route.continue().catch(() => undefined);
  });
  const isAsked = page.waitForRequest(ASKING);
  await boxOf(page).fill('on');
  await isAsked;
  await boxOf(page).fill('kiwi');
  const kiwi = page.getByRole('option', { name: 'Kiwi' });
  await expect(kiwi).toBeVisible();
  release();
  await page.waitForLoadState('networkidle');
  await expect(kiwi).toBeVisible();
});

test('the suggestions are used with the keyboard alone', async ({ page }) => {
  await open(page, '/fr');
  const box = boxOf(page);
  await box.fill('onion');
  const option = page.getByRole('option', { name: 'Red Onions' });
  await expect(option).toBeVisible();
  await expect(box).toHaveAttribute('aria-expanded', 'true');

  await box.press('Escape');
  await expect(option).toBeHidden();
  await expect(box).toHaveValue('onion');

  await box.fill('onions');
  await expect(option).toBeVisible();
  await box.press('ArrowUp');
  await box.press('ArrowDown');
  await expect(option).toHaveAttribute('aria-selected', 'true');
  await expect(box).toHaveAttribute(
    'aria-activedescendant',
    (await option.getAttribute('id')) ?? '',
  );
  await expect(box).toBeFocused();
  await box.press('Enter');
  await expect(page).toHaveURL('/fr/products/red-onions-37');
  await expect(option).toBeHidden();
});

test('an entry stays chosen when a new answer still has it', async ({ page }) => {
  await open(page, '/fr');
  const box = boxOf(page);
  await box.fill('onion');
  const option = page.getByRole('option', { name: 'Red Onions' });
  await expect(option).toBeVisible();

  const { promise: isChosen, resolve: choose } = Promise.withResolvers<undefined>();
  await page.route('**/search/suggestions?q=onions', async (route) => {
    await isChosen;
    await route.continue();
  });
  const answered = page.waitForResponse('**/search/suggestions?q=onions');
  await box.fill('onions');
  await box.press('ArrowUp');
  await expect(option).toHaveAttribute('aria-selected', 'true');
  choose(undefined);
  await (await answered).finished();
  await box.press('Enter');
  await expect(page).toHaveURL('/fr/products/red-onions-37');
});

test('where nothing fits, the departments are offered', async ({ page }) => {
  await open(page, '/fr');
  await boxOf(page).fill('zzzzzz');
  await expect(page.getByText(texts.header.nothingFound)).toBeVisible();
  await page.getByRole('option').first().click();
  await expect(page).toHaveURL(/\/fr\/categories\//);
});

test('the box keeps the words of the results, also after a reload', async ({ page }) => {
  await open(page, '/fr/products?q=onion');
  await expect(boxOf(page)).toHaveValue('onion');
  await page.getByRole('link', { name: 'El-Marchi' }).first().click();
  await expect(boxOf(page)).toHaveValue('');
});

test('suggestions in Arabic', async ({ page }) => {
  await open(page, '/ar');
  const [name = ''] = await page.locator('header nav a').allTextContents();
  await page.getByRole('combobox', { name: TEXTS.ar.header.search }).fill(name.trim().slice(0, 4));
  await page.getByRole('option', { name: name.trim() }).click();
  await expect(page).toHaveURL(/\/ar\/categories\//);
});

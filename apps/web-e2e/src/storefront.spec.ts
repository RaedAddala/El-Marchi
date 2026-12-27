import { expect, open, test } from './support/test.js';
import { type Locale, TEXTS } from './support/texts.js';

test.describe('what the server sends', () => {
  test('is the page itself, with its data and its links to other languages', async ({
    request,
  }) => {
    const response = await request.get('/ar/categories/food');
    const html = await response.text();

    expect(response.status()).toBe(200);
    expect(response.headers()['cache-control']).toBe(
      'public, max-age=0, s-maxage=60, stale-while-revalidate=300',
    );
    expect(html).toContain('ng-server-context="ssr"');
    expect(html).toMatch(/<html[^>]* lang="ar"[^>]* dir="rtl"|<html[^>]* dir="rtl"[^>]* lang="ar"/);
    expect(html).toContain('<h1');
    expect(html).toMatch(/<app-product-card/);
    expect(html).toMatch(/hreflang="fr"[^>]*href="[^"]*\/fr\/categories\/food"/);
  });

  test('leads an address without a language to the one that suits', async ({ request }) => {
    const ask = (headers: Record<string, string>) =>
      request.get('/products?q=a', { headers, maxRedirects: 0 });

    const byBrowser = await ask({ 'Accept-Language': 'ar-TN,fr;q=0.5' });
    expect(byBrowser.status()).toBe(302);
    expect(byBrowser.headers()['location']).toBe('/ar/products?q=a');
    expect(byBrowser.headers()['cache-control']).toBe('private, no-store');
    const byChoice = await ask({ 'Accept-Language': 'ar', Cookie: 'locale=en' });
    expect(byChoice.headers()['location']).toBe('/en/products?q=a');
  });

  test('says 404 for a page, a product and a category there is not', async ({ request }) => {
    for (const path of ['/fr/nothing', '/fr/products/nothing', '/fr/categories/nothing']) {
      expect((await request.get(path)).status(), path).toBe(404);
    }
  });

  test('tells search engines what there is', async ({ request }) => {
    const robots = await (await request.get('/robots.txt')).text();
    expect(robots).toContain('Disallow: /*/account');
    expect(robots).toMatch(/^Sitemap: http\S+\/sitemap\.xml$/m);

    const index = await (await request.get('/sitemap.xml')).text();
    expect(index).toContain('/sitemap-pages.xml');
    const products = await (await request.get('/sitemap-1.xml')).text();
    const [, address = ''] = /<loc>([^<]*\/fr\/products\/[^<]*)<\/loc>/.exec(products) ?? [];
    expect((await request.get(new URL(address).pathname)).status()).toBe(200);
  });

  test('describes a product to them', async ({ page }) => {
    await open(page, '/en/products/red-onions-37');
    const data = await page.locator('script[type="application/ld+json"]').textContent();
    const { origin } = new URL(page.url());
    const [way, product] = JSON.parse(data ?? '') as [{ itemListElement: object[] }, object];
    expect(way.itemListElement[0]).toMatchObject({
      name: TEXTS.en.common.home,
      item: `${origin}/en`,
    });
    expect(product).toMatchObject({
      '@type': 'Product',
      name: 'Red Onions',
      url: `${origin}/en/products/red-onions-37`,
      offers: { price: 1.99, priceCurrency: 'TND' },
    });
    await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute('content', 'en_TN');
  });
});

test('the name of a product cannot end the data of its page', async ({ page }) => {
  const name = '</script><script>alert(1)</script>';
  await page.route('**/api/v1/products/by-slug/red-onions-37', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...((await response.json()) as object), name } });
  });
  await open(page, '/en/products?q=onion');
  await page.locator('app-product-card a[href$="/red-onions-37"]').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
  const data = await page.locator('script[type="application/ld+json"]').textContent();
  expect(data).not.toContain('<');
  expect(JSON.parse(data ?? '')).toMatchObject([{ '@type': 'BreadcrumbList' }, { name }]);
});

for (const locale of ['fr', 'ar'] satisfies Locale[]) {
  const texts = TEXTS[locale];

  test(`browsing in ${locale}: a department, a category, a product, the way back`, async ({
    page,
  }) => {
    await open(page, `/${locale}`);
    await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(texts.home.title);

    const doors = page.getByRole('navigation', { name: texts.home.departments });
    await doors.locator('a[href$="/categories/home"]').click();
    await expect(page).toHaveURL(`/${locale}/categories/home`);
    await expect(page.getByRole('main')).toBeFocused();

    const categories = page.getByRole('navigation', { name: texts.list.categories });
    await categories.locator('a[href$="/categories/furniture"]').click();
    await expect(page).toHaveURL(`/${locale}/categories/furniture`);
    const furniture = page.getByRole('region', {
      name: await categories.locator('[aria-current=page]').innerText(),
    });
    await expect(furniture).toHaveAttribute('aria-busy', 'false');
    const card = furniture.locator('app-product-card a').first();
    const name = await card.getByRole('heading').textContent();
    await card.click();

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name ?? '');
    await expect(page.getByText(texts.product.soldBy)).toBeVisible();
    await expect(page.getByRole('heading', { name: texts.product.related })).toBeVisible();

    const trail = page.getByRole('navigation', { name: texts.common.breadcrumb });
    await trail.locator('a[href$="/categories/furniture"]').click();
    await expect(page).toHaveURL(`/${locale}/categories/furniture`);
  });

  test(`filtering, sorting and paging in ${locale} are in the address`, async ({ page }) => {
    await open(page, `/${locale}/products`);
    await page.getByLabel(texts.list.priceFrom, { exact: true }).fill('10');
    await page.getByLabel(texts.list.priceTo, { exact: true }).fill('12,5');
    await page.getByRole('button', { name: texts.list.apply }).click();
    await expect(page).toHaveURL(/from=10&to=12,5|from=10&to=12%2C5/);
    await page.getByLabel(texts.list.sort).selectOption({ label: texts.list.sorts.priceDesc });
    await expect(page).toHaveURL(/sort=priceDesc/);

    const prices = async () => {
      const shown = await page.locator('app-product-card app-price').allTextContents();
      return shown.map((price) => Number(/[\d,]+/.exec(price)?.[0].replace(',', '.')));
    };
    // Until the new list is there the page shows none, or the one before.
    await expect(async () => {
      const shown = await prices();
      expect(shown.length).toBeGreaterThan(1);
      expect(shown.filter((price) => price < 10 || price > 12.5)).toEqual([]);
      expect(shown).toEqual([...shown].sort((one, other) => other - one));
    }).toPass();
    const found = await prices();

    await page.reload();
    await expect.poll(prices).toEqual(found);
    await page.getByRole('link', { name: texts.list.clear }).click();
    await expect(page).not.toHaveURL(/from=/);

    const pages = page.getByRole('navigation', { name: texts.pages.label });
    await pages.getByRole('link', { name: texts.pages.next }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(pages.locator('[aria-current=page]')).toHaveText('2');
    await page.goBack();
    await expect(pages.locator('[aria-current=page]')).toHaveText('1');
  });

  test(`searching in ${locale} finds products, and says so when there are none`, async ({
    page,
  }) => {
    await open(page, `/${locale}`);
    const box = page.getByRole('combobox', { name: texts.header.search });
    await box.fill('onion');
    await box.press('Enter');
    await expect(page).toHaveURL(`/${locale}/products?q=onion`);
    await expect(page.locator('app-product-card').first()).toContainText('Red Onions');

    await box.fill('zzzzzz');
    await page.getByRole('button', { name: texts.header.submitSearch }).click();
    await expect(page.getByRole('heading', { name: texts.list.empty })).toBeVisible();
  });
}

test('another language turns the page without loading it anew', async ({ page }) => {
  await open(page, '/fr/products/red-onions-37?a=1');
  await expect(page.locator('app-price').first()).toHaveText(/1,990\sDT/);
  await page.evaluate(() => {
    document.body.setAttribute('data-same', 'yes');
  });

  await page.getByRole('button', { name: 'Français' }).click();
  await page.getByRole('banner').getByRole('link', { name: 'العربية' }).click();

  await expect(page).toHaveURL('/ar/products/red-onions-37?a=1');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.locator('app-price').first()).toHaveText(/1,990\s\S*د\.ت/);
  await expect(page.getByText(TEXTS.ar.product.soldBy)).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-same', 'yes');

  await page.goto('/');
  await expect(page).toHaveURL('/ar');
});

test('a list is narrowed to one seller and to what is in stock', async ({ page }) => {
  const { list } = TEXTS.en;
  await open(page, '/en/products');
  const seller = page.locator('select[name=seller]');
  const shop = (await seller.locator('option').nth(1).getAttribute('value')) ?? '';
  await seller.selectOption(shop);
  await page.getByLabel(list.inStock).check();
  await page.getByRole('button', { name: list.apply }).click();
  await expect(page).toHaveURL(`/en/products?seller=${shop}&inStock=true`);
  const name = (await seller.locator('option:checked').textContent())
    ?.replace(/\(\d+\)/, '')
    .trim();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    list.from.replace('{seller}', name ?? ''),
  );

  await page.reload();
  await expect(seller).toHaveValue(shop);
  await expect(page.getByLabel(list.inStock)).toBeChecked();
  await page.getByRole('link', { name: list.clear }).click();
  await expect(page).toHaveURL('/en/products');
  await expect(seller).toHaveValue('');
});

test('the search works before the scripts do', async ({ browser, visitor }) => {
  const context = await browser.newContext({ extraHTTPHeaders: visitor, javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/en');
  await page.getByRole('combobox').fill('onion');
  await page.getByRole('combobox').press('Enter');
  await expect(page.locator('app-product-card').first()).toContainText('Red Onions');
  await context.close();
});

for (const locale of ['en', 'ar'] satisfies Locale[]) {
  test(`the pictures of a product in ${locale}: from one to the next, and enlarged`, async ({
    page,
  }) => {
    const texts = TEXTS[locale];
    await open(page, `/${locale}/products/annibale-colombo-bed-11`);
    const strip = page.getByRole('list', { name: texts.product.pictures }).first();
    const small = page.getByRole('list', { name: texts.product.pictures }).last();
    const [first, second, third] = [0, 1, 2].map((index) => small.getByRole('button').nth(index));
    await expect(first ?? small).toHaveAttribute('aria-pressed', 'true');

    await second?.click();
    await expect(second ?? small).toHaveAttribute('aria-pressed', 'true');
    await expect(strip.getByRole('button').nth(1)).toBeInViewport({ ratio: 0.9 });

    // As a finger does it.
    await strip.evaluate((element) => {
      element.scrollBy({ left: element.scrollLeft, behavior: 'instant' });
    });
    await expect(third ?? small).toHaveAttribute('aria-pressed', 'true');

    const large = page.getByRole('dialog');
    await strip.getByRole('button').nth(2).click();
    await expect(large.getByRole('img')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(large).toBeHidden();
    await expect(strip.getByRole('button').nth(2)).toBeFocused();
  });
}

test('the smaller file of a picture is taken where there is one', async ({ page }) => {
  await page.route('**/api/v1/products/by-slug/red-onions-37', async (route) => {
    const response = await route.fetch();
    const product = (await response.json()) as { images: { variants: object[] }[] };
    const images = product.images.map((image) => ({
      ...image,
      variants: image.variants.map((variant) => ({ ...variant, avifUrl: '/media/small.avif' })),
    }));
    await route.fulfill({ response, json: { ...product, images } });
  });
  await open(page, '/en/products?q=onion');
  const asked = page.waitForRequest('**/media/small.avif');
  await page.locator('app-product-card a[href$="/red-onions-37"]').click();
  expect((await asked).resourceType()).toBe('image');
});

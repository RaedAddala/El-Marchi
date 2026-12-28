import type { APIRequestContext, Browser, Page } from '@playwright/test';
import { randomInt, randomUUID } from 'node:crypto';
import { faults, overflow } from './support/accessibility.js';
import { linkIn, mailTo } from './support/mailbox.js';
import { expect, open, SEEDED_PASSWORD, test } from './support/test.js';
import { MANAGE, TEXTS } from './support/texts.js';

const manage = MANAGE.en;
const { common, order, payment } = TEXTS.en;

const PICTURE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

/** As a page of the store sends it. */
async function send(request: APIRequestContext, path: string, data: object): Promise<unknown> {
  const headers = { Origin: 'http://localhost:4200', 'X-CSRF-Protection': '1' };
  const answer = await request.post(`/api/v1/${path}`, { data, headers });
  expect(answer.ok(), await answer.text()).toBe(true);
  return answer.status() === 204 ? undefined : answer.json();
}

/** Without the form: what is tested here begins behind it. */
async function signIn({ request }: Page, who: string): Promise<void> {
  await send(request, 'auth/login', { email: `${who}@seed.example`, password: SEEDED_PASSWORD });
}

async function inOwnWindow<Result>(
  browser: Browser,
  who: string,
  work: (page: Page) => Promise<Result>,
): Promise<Result> {
  const extraHTTPHeaders = { 'X-Forwarded-For': `198.18.${randomInt(256)}.${randomInt(1, 255)}` };
  const context = await browser.newContext({ extraHTTPHeaders });
  try {
    const page = await context.newPage();
    await signIn(page, who);
    return await work(page);
  } finally {
    await context.close();
  }
}

interface Item {
  readonly id: string;
  readonly name: string;
}

async function firstOf(page: Page, path: string): Promise<Item> {
  const { items } = (await (await page.request.get(`/api/v1/${path}`)).json()) as {
    items: readonly Item[];
  };
  const [first] = items;
  if (!first) throw new Error(`Nothing in ${path}`);
  return first;
}

async function newProduct(page: Page): Promise<Item> {
  const { id: categoryId } = await firstOf(page, 'categories');
  const data = {
    categoryId,
    name: `Lamp ${randomUUID().slice(0, 8)}`,
    sourceLocale: 'en',
    price: 25_000,
    stock: 5,
  };
  return (await send(page.request, 'products', data)) as Item;
}

const said = (page: Page, text: string) => page.getByRole('status').getByText(text);

test('a product from its first draft to the money going back', async ({
  page,
  browser,
  hasMail,
}) => {
  test.slow();
  const name = `Lantern ${randomUUID().slice(0, 8)}`;
  await signIn(page, 'seller1');

  await test.step('the seller writes it down', async () => {
    await open(page, '/en');
    await page.getByRole('banner').getByText('Aaliyah').click();
    await page.getByRole('link', { name: TEXTS.en.header.manageShop }).click();
    await page.getByRole('link', { name: manage.pages.products, exact: true }).click();
    await page.getByRole('link', { name: manage.products.add }).click();
    await page.getByRole('button', { name: manage.products.create }).click();
    await expect(page.getByLabel(manage.products.name).first()).toBeFocused();
    await page.getByLabel(manage.products.name).first().fill(name);
    await page.getByLabel(manage.products.price).fill('12,5');
    await page.getByLabel(manage.products.stock).fill('3');
    await page.getByLabel(manage.products.categoryId).selectOption({ index: 1 });
    await page.getByRole('button', { name: manage.products.create }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(page.getByLabel(manage.products.price)).toHaveValue('12.500');
  });

  await test.step('adds pictures, and puts it on sale', async () => {
    const files = [1, 2].map((number) => ({
      name: `${number}.png`,
      mimeType: 'image/png',
      buffer: PICTURE,
    }));
    await page.getByLabel(manage.images.add).setInputFiles(files);
    await expect(page.getByRole('img', { name: 'Picture 2' })).toBeVisible();
    await page.getByRole('button', { name: 'Remove picture 2' }).click();
    await expect(page.getByRole('img', { name: 'Picture 2' })).toHaveCount(0);
    await page.getByRole('button', { name: manage.products.do.publish }).click();
    await expect(said(page, manage.products.done.publish)).toBeVisible();
  });

  const context = await browser.newContext({
    extraHTTPHeaders: { 'X-Forwarded-For': `198.18.${randomInt(256)}.${randomInt(1, 255)}` },
  });
  const customer = await context.newPage();
  await test.step('somebody new buys it', async () => {
    const { request } = customer;
    const email = `e2e-${randomUUID()}@example.com`;
    const password = randomUUID();
    await send(request, 'auth/signup', { name: 'Karim', email, password });
    if (hasMail) {
      const token = linkIn(await mailTo(request, email)).split('#token=')[1];
      await send(request, 'auth/confirm-email', { token });
    }
    await send(request, 'auth/login', { email, password });
    await send(request, 'me/addresses', {
      ...{ name: 'Karim', phone: '+21620123456', line1: '1 Rue de Marseille' },
      ...{ city: 'Tunis', region: 'TN-11', postalCode: '1000' },
    });
    await send(request, 'cart/lines', { productId: page.url().split('/').at(-1), quantity: 2 });
    await open(customer, '/en/checkout');
    await customer.getByRole('button', { name: TEXTS.en.checkout.place }).click();
    await expect(customer.getByText(order.thanks)).toBeVisible();
  });
  const heading = await customer.getByRole('heading', { level: 2, name: /^Order / }).innerText();
  const number = heading.replace('Order ', '');

  await test.step('the seller sends it', async () => {
    await page.getByRole('link', { name: manage.pages.orders, exact: true }).click();
    await page.getByLabel(manage.orders.number).fill(number.slice(0, 6).toLowerCase());
    await page.getByRole('button', { name: manage.filter }).click();
    await expect(page).toHaveURL(/[?&]q=/);
    await page.getByRole('link', { name: number }).click();
    await expect(page.getByRole('cell', { name })).toBeVisible();
    await expect(page.getByText('1 Rue de Marseille')).toBeVisible();
    await expect(page.getByRole('heading', { name: manage.orders.whole })).toHaveCount(0);
    for (const step of ['confirm', 'ship', 'deliver'] as const) {
      await page.getByRole('button', { name: manage.orders.do[step], exact: true }).click();
      await expect(said(page, manage.orders.done[step])).toBeVisible();
    }
    await expect(page.getByText(manage.payment.paid, { exact: true })).toBeVisible();
    await customer.reload();
    await expect(customer.getByText(order.status.delivered, { exact: true })).toBeVisible();
    await context.close();
  });

  await test.step('the staff gives some of it back', async () => {
    await inOwnWindow(browser, 'manager', async (staff) => {
      await open(staff, `/en/manage/orders?q=${number}`);
      await staff.getByRole('link', { name: number }).click();
      const amount = staff.getByLabel(/^Pay back/);
      await amount.fill('1000');
      await staff.getByRole('button', { name: manage.orders.giveBackNow }).click();
      await expect(staff.getByRole('main').getByRole('alert')).toBeVisible();
      await amount.fill('5');
      await staff.getByRole('button', { name: manage.orders.giveBackNow }).click();
      await expect(said(staff, manage.orders.givenBack)).toBeVisible();
      await expect(staff.getByText(manage.reasons.staff)).toBeVisible();
      await expect(amount).toHaveValue('');

      await staff.getByRole('link', { name: manage.pages.refunds, exact: true }).click();
      await staff.getByRole('button', { name: `I have sent it: ${number}` }).click();
      await expect(said(staff, manage.refunds.confirmed)).toBeVisible();
      const row = staff.getByRole('row').filter({ hasText: number });
      await expect(row.getByText(manage.refundStates.done)).toBeVisible();
      await expect(row.getByText(payment.cash_on_delivery)).toBeVisible();
    });
  });

  await page.goBack();
  await page.getByRole('link', { name: manage.pages.products, exact: true }).click();
  await page.getByRole('link', { name }).click();
  await expect(page.getByLabel(manage.products.stock)).toHaveValue('1');
  await page.getByRole('button', { name: manage.products.do.archive }).click();
  await expect(said(page, manage.products.done.archive)).toBeVisible();
});

test('two people change one product: the second is told, and loses nothing', async ({
  page,
  browser,
}) => {
  await signIn(page, 'seller2');
  const { id, name } = await newProduct(page);
  const field = (of: Page, key: 'name' | 'price' | 'stock' | 'brand') =>
    of.getByLabel(manage.products[key]).first();
  const save = (of: Page) => of.getByRole('button', { name: common.save }).click();
  await open(page, `/en/manage/products/${id}`);
  await field(page, 'name').fill(`${name} of brass`);
  await field(page, 'price').fill('30');

  await inOwnWindow(browser, 'manager', async (staff) => {
    await open(staff, `/en/manage/products/${id}`);
    await field(staff, 'name').fill(`${name} of copper`);
    await field(staff, 'stock').fill('9');
    await save(staff);
    await expect(said(staff, common.saved)).toBeVisible();
  });

  await save(page);
  const notice = page.getByRole('alert').filter({ hasText: manage.overtaken });
  await expect(notice.getByRole('listitem')).toHaveText([`Name: ${name} of copper`]);
  await expect(field(page, 'name')).toHaveValue(`${name} of brass`);
  await expect(field(page, 'price')).toHaveValue('30');
  await expect(field(page, 'stock')).toHaveValue('9');

  await field(page, 'brand').fill('Souk');
  await save(page);
  await expect(said(page, common.saved)).toBeVisible();
  await expect(notice).toHaveCount(0);
  const saved: unknown = await (await page.request.get(`/api/v1/products/${id}`)).json();
  expect(saved).toMatchObject({
    ...{ name: `${name} of brass`, brand: 'Souk', stock: 9 },
    price: { amount: 30_000 },
  });
});

test('a seller finds only what belongs to their own shop', async ({ page, browser }) => {
  test.slow();
  const theirs = await inOwnWindow(browser, 'seller2', async (other) => ({
    shop: ((await (await other.request.get('/api/v1/me/shop')).json()) as Item).name,
    product: await firstOf(other, 'products/managed'),
    order: await firstOf(other, 'seller-orders'),
  }));
  await signIn(page, 'seller1');
  await expect(send(page.request, `products/${theirs.product.id}/archive`, {})).rejects.toThrow(
    'not_found',
  );
  await expect(send(page.request, `seller-orders/${theirs.order.id}/cancel`, {})).rejects.toThrow(
    'not_found',
  );

  for (const path of [`products/${theirs.product.id}`, `orders/${theirs.order.id}`]) {
    await open(page, `/en/manage/${path}`);
    await expect(page.getByRole('main').getByRole('alert'), path).toHaveText(
      TEXTS.en.problems.not_found,
    );
    await expect(page.getByRole('main').getByRole('textbox'), path).toHaveCount(0);
  }
  await open(page, `/en/manage/products?q=${encodeURIComponent(theirs.product.name)}`);
  await expect(page.getByRole('main').getByText(theirs.product.name)).toHaveCount(0);
  for (const path of ['', 'sales', 'orders', 'products']) {
    await open(page, `/en/manage/${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('main').getByText(theirs.shop), path).toHaveCount(0);
  }
  for (const path of ['categories', 'shops', 'refunds', 'users', 'log', 'jobs', 'settings']) {
    await open(page, `/en/manage/${path}`);
    await expect(page.getByRole('heading', { name: TEXTS.en.notFound.title }), path).toBeVisible();
  }
  await open(page, '/en/manage');
  const { overview, orders, products, sales, delivery } = manage.pages;
  await expect(page.getByRole('navigation', { name: manage.title }).getByRole('link')).toHaveText([
    overview,
    orders,
    products,
    sales,
    delivery,
  ]);
});

test('nobody else can open the back office', async ({ page }) => {
  await open(page, '/en/manage/orders');
  await expect(page).toHaveURL('/en/sign-in?returnTo=%2Fen%2Fmanage%2Forders');
  await signIn(page, 'customer2');
  for (const path of ['manage', 'manage/orders', 'manage/settings']) {
    await open(page, `/en/${path}`);
    await expect(page.getByRole('heading', { name: TEXTS.en.notFound.title }), path).toBeVisible();
  }
  await open(page, '/en');
  await expect(page.locator('a[href="/en/account"]')).toHaveCount(1);
  await expect(page.locator('a[href*="/manage"]')).toHaveCount(0);
});

test('a role is given after asking for the password, when the last time is long ago', async ({
  page,
  browser,
}) => {
  await signIn(page, 'admin');
  const context = await browser.newContext();
  const email = `e2e-${randomUUID()}@example.com`;
  const data = { name: 'Karim', email, password: randomUUID() };
  await send(context.request, 'auth/signup', data);
  await context.close();
  await open(page, `/en/manage/users?q=${encodeURIComponent(email)}`);
  await page.getByRole('link', { name: 'Karim' }).click();
  await page.getByRole('checkbox', { name: /^Seller/ }).check();

  // The session is a moment old. The API is made to say once that it is older.
  await page.route(
    '**/api/v1/users/*',
    (route) =>
      route.fulfill({
        status: 403,
        contentType: 'application/problem+json',
        json: {
          ...{ type: 'about:blank', title: 'Forbidden', status: 403 },
          code: 'recent_auth_required',
        },
      }),
    { times: 1 },
  );
  await page.getByRole('main').getByRole('button', { name: common.save }).click();
  const dialog = page.getByRole('dialog', { name: TEXTS.en.stepUp.title });
  await dialog.getByLabel(TEXTS.en.fields.password).fill(SEEDED_PASSWORD);
  await dialog.getByRole('button', { name: TEXTS.en.stepUp.confirm }).click();
  await expect(said(page, common.saved)).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Role changed' })).toBeVisible();

  await page.getByRole('button', { name: manage.people.disable }).click();
  await expect(page.getByText(manage.accountStates.disabled, { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: /^Seller/ })).toBeChecked();
  await expect(page.getByRole('button', { name: manage.people.enable })).toBeVisible();
});

test('a department is added, renamed and deleted', async ({ page }) => {
  await signIn(page, 'manager');
  const name = `Garden ${randomUUID().slice(0, 8)}`;
  await open(page, '/en/manage/categories');
  await page.getByRole('button', { name: manage.categories.add }).click();
  const dialog = page.getByRole('dialog');
  for (const language of ['Français', 'English', 'العربية']) {
    await dialog.getByLabel(language).fill(name);
  }
  await dialog.getByLabel(manage.slug).fill(name.toLowerCase().replace(' ', '-'));
  await dialog.getByRole('button', { name: common.save }).click();
  await page.getByRole('button', { name: `Change: ${name}` }).click();
  await dialog.getByLabel('English').fill(`${name} and terrace`);
  await dialog.getByRole('button', { name: common.save }).click();
  await page.getByRole('button', { name: `Change: ${name} and terrace` }).click();
  await dialog.getByRole('button', { name: manage.categories.delete }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(name)).toHaveCount(0);
});

const PAGES = {
  admin: [
    ...['', 'orders', 'products', 'products/new', 'sales', 'categories', 'shops', 'shops/new'],
    ...['refunds', 'users', 'log', 'jobs', 'settings'],
  ],
  seller1: ['', 'delivery'],
};
/** One of each list has a page as well. */
const LISTS = {
  orders: 'seller-orders',
  products: 'products/managed',
  shops: 'sellers/managed',
  users: 'users',
};

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`in the ${colorScheme} theme, on a phone`, () => {
    test.use({ colorScheme, viewport: { width: 360, height: 740 } });

    const isFine = async (page: Page, path: string) => {
      await open(page, `/ar/manage/${path}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await faults(page)).toEqual([]);
      expect(await overflow(page)).toBe(0);
    };

    for (const [who, pages] of Object.entries(PAGES)) {
      for (const path of pages) {
        test(`manage/${path} of ${who} is accessible, and not too wide`, async ({ page }) => {
          await signIn(page, who);
          await isFine(page, path);
        });
      }
    }
    for (const [list, path] of Object.entries(LISTS)) {
      test(`one of manage/${list} is accessible, and not too wide`, async ({ page }) => {
        await signIn(page, 'admin');
        await isFine(page, `${list}/${(await firstOf(page, path)).id}`);
      });
    }
  });
}

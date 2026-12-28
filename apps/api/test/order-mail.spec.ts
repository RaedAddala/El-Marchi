import { paymentPageSchema, type Cart } from '@el-marchi/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startTestApp, type TestApp } from './support/app.js';
import { addCategory, addProduct, addShop } from './support/catalog.js';
import { KonnectGateway, useGateways } from './support/gateways.js';
import { mailOn, mailTo } from './support/mailbox.js';
import { addAddress, buy, fill, place, sendsFrom } from './support/orders.js';
import { addPerson, signedIn } from './support/people.js';
import { runSql } from './support/postgres.js';

/** French in Tunisia, as the browser writes it. */
const written = (amount: number, currency: string, digits: number): string =>
  new Intl.NumberFormat('fr-TN', { style: 'currency', currency }).format(amount / 10 ** digits);

describe('the sum of an order', () => {
  let api: TestApp;

  afterEach(async () => {
    await api.close();
  });

  it.each([
    ['TND', 3],
    ['EUR', 2],
    ['JPY', 0],
  ])('is the same in the cart, the order and the mail in %s', async (currency, digits) => {
    api = await startTestApp({
      env: { STORE_COUNTRY: 'TN', STORE_CURRENCY: currency, ...mailOn() },
    });
    const staff = await signedIn(api, await addPerson(api, 'manager'));
    const shop = await addShop(api);
    const person = await addPerson(api);
    const browser = await signedIn(api, person);
    const verify = (email: string) =>
      runSql(
        api.database.url,
        `update users set email_verified_at = now() where email = '${email}'`,
      );
    await verify(shop.person.email);
    await sendsFrom(shop);
    const shelf = await addCategory(staff);
    const lamp = await addProduct(shop, shelf, { price: 118_455, stock: 9, name: 'Lampe <b>' });
    const bowl = await addProduct(shop, shelf, { price: 9995, stock: 9 });
    await fill(browser, [lamp, 3], [bowl, 1]);
    const cart = (await browser.get('/api/v1/cart').expect(200)).body as Cart;
    const address = await addAddress(browser);

    const total = cart.total.amount + 400;
    const tooSoon = await place(browser, {
      addressId: address.id,
      paymentMethod: 'cash_on_delivery',
      total,
    });
    expect([tooSoon.status, (tooSoon.body as { code: string }).code]).toEqual([
      403,
      'email_not_verified',
    ]);
    await verify(person.email);

    const order = await buy(browser, address);
    expect(cart.total).toEqual({ amount: 3 * 118_455 + 9995, currency });
    expect(order.subtotal).toEqual(cart.total);
    expect(order.total).toEqual({ amount: total, currency });

    const mail = await mailTo(person.email);
    const body = JSON.stringify(mail).replaceAll('\u202f', ' ').replaceAll('\u00a0', ' ');
    for (const amount of [3 * 118_455, 9995, 400, total]) {
      const text = written(amount, currency, digits);
      expect(body).toContain(text.replaceAll('\u202f', ' ').replaceAll('\u00a0', ' '));
    }
    expect(body).toContain(order.number);
    expect(body).toContain('Lampe &lt;b&gt;');
  });
});

it('an order that is paid online is confirmed when it is paid, not before', async () => {
  const gateway = new KonnectGateway();
  useGateways([gateway]);
  const api = await startTestApp({
    env: { STORE_COUNTRY: 'TN', PAYMENT_PROVIDERS: 'konnect', ...mailOn() },
  });
  try {
    const staff = await signedIn(api, await addPerson(api, 'manager'));
    const shop = await addShop(api);
    const person = await addPerson(api);
    await runSql(api.database.url, 'update users set email_verified_at = now()');
    await sendsFrom(shop);
    const lamp = await addProduct(shop, await addCategory(staff), { price: 1000, stock: 9 });
    const browser = await signedIn(api, person);
    await fill(browser, [lamp, 1]);
    const { id, number } = await buy(browser, await addAddress(browser), 'konnect');
    const mails = () =>
      runSql(api.database.url, `select 1 from pgboss.job where name = 'order_mail'`);
    expect(await mails()).toHaveLength(0);

    const started = await browser.post(`/api/v1/me/orders/${id}/pay`).expect(200);
    const ref = gateway.pay(paymentPageSchema.parse(started.body).url);
    const back = await browser.get('/api/v1/payments/webhooks/konnect').query({ payment_ref: ref });
    expect(back.headers['location']).toBe(
      `http://localhost:4200/fr/account/orders/${id}?returned=true`,
    );
    expect((await mailTo(person.email)).Text).toContain(number);
    expect(await mails()).toHaveLength(1);
  } finally {
    await api.close();
    vi.unstubAllGlobals();
  }
});

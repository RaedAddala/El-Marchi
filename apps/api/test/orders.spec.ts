import {
  orderCountsSchema,
  orderSchema,
  pageSchema,
  problemSchema,
  salesSchema,
  sellerOrderSchema,
  type Address,
  type Order,
  type Product,
  type SellerOrder,
} from '@el-marchi/contracts';
import { randomUUID } from 'node:crypto';
import type TestAgent from 'supertest/lib/agent.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as z from 'zod';
import { defineJob } from '../src/platform/jobs/job.js';
import { Jobs } from '../src/platform/jobs/jobs.service.js';
import { startTestApp, type TestApp } from './support/app.js';
import {
  addCategory,
  addProduct,
  addShop,
  edit,
  type Shelf,
  type Shop,
} from './support/catalog.js';
import { addAddress, buy, fill, place, quote, sendsFrom } from './support/orders.js';
import { addPerson, signedIn } from './support/people.js';
import { runSql } from './support/postgres.js';

const DETAILS = 'Banque de l’Habitat\nIBAN TN59 1000 6035 1835 9847 8831';

const refusal = (response: { status: number; body: unknown }) => [
  response.status,
  problemSchema.parse(response.body).code,
];

describe('orders', () => {
  let api: TestApp;
  let staff: TestAgent;
  let shop: Shop;
  let shelf: Shelf;

  beforeAll(async () => {
    vi.stubEnv('BANK_TRANSFER_DETAILS', DETAILS);
    api = await startTestApp({
      env: { TRUST_PROXY: '1', STORE_COUNTRY: 'TN', STORE_TAX_RATE: '19' },
    });
    staff = await signedIn(api, await addPerson(api, 'manager'));
    shop = await sendsFrom(await addShop(api));
    shelf = await addCategory(staff);
  });

  afterAll(async () => {
    await api.close();
  });

  it('do not start in a store that names a way to pay nobody has written', async () => {
    const start = startTestApp({ env: { PAYMENT_PROVIDERS: 'manual,shells' } });
    await expect(start).rejects.toThrow('there is no provider "shells"');
  });

  const sold = (stock: number, price = 1000, from = shop): Promise<Product> =>
    addProduct(from, shelf, { stock, price });
  const customer = async (): Promise<{ browser: TestAgent; address: Address }> => {
    const browser = await signedIn(api, await addPerson(api));
    return { browser, address: await addAddress(browser) };
  };
  const stockOf = async ({ id }: Product): Promise<number> => {
    const response = await staff.get(`/api/v1/products/${id}`).expect(200);
    return (response.body as Product).stock;
  };
  const read = async (browser: TestAgent, { id }: Order): Promise<Order> =>
    orderSchema.parse((await browser.get(`/api/v1/me/orders/${id}`).expect(200)).body);
  const act = (browser: TestAgent, id: string, action: string) =>
    browser.post(`/api/v1/seller-orders/${id}/${action}`);
  const partsOf = async ({ browser }: Shop): Promise<SellerOrder[]> => {
    const response = await browser.get('/api/v1/seller-orders').expect(200);
    return pageSchema(sellerOrderSchema).parse(response.body).items;
  };

  it('are placed from the cart, and keep what was agreed', async () => {
    const product = await sold(5, 1250);
    const { browser, address } = await customer();
    await fill(browser, [product, 2]);
    expect(await quote(browser, address)).toMatchObject({
      parcels: [{ zone: 'city', shipping: { amount: 400 }, items: [{ quantity: 2 }] }],
      total: { amount: 2900 },
      problem: null,
      paymentMethods: ['cash_on_delivery', 'bank_transfer'],
    });
    const order = await buy(browser, address);
    expect(order).toMatchObject({
      number: expect.stringMatching(/^[2-9A-Z]{4}-[2-9A-Z]{4}$/) as string,
      paymentStatus: 'to_collect',
      delivery: { name: address.name, city: 'Tunis', region: 'TN-11' },
      subtotal: { amount: 2500 },
      shipping: { amount: 400 },
      total: { amount: 2900 },
      tax: { amount: 463 },
      cancelled: { amount: 0 },
      parcels: [{ status: 'pending', items: [{ price: { amount: 1250 }, quantity: 2 }] }],
    });
    expect(await stockOf(product)).toBe(3);
    expect((await browser.get('/api/v1/cart').expect(200)).body).toMatchObject({ count: 0 });

    const now = (await staff.get(`/api/v1/products/${product.id}`).expect(200)).body as Product;
    await edit(shop.browser, now, { name: 'Another name', price: 9999 }).expect(200);
    await browser.patch(`/api/v1/me/addresses/${address.id}`).send({ city: 'Ariana' }).expect(200);
    await browser.delete(`/api/v1/me/addresses/${address.id}`).expect(204);
    expect(await read(browser, order)).toEqual(order);
    const { browser: stranger } = await customer();
    await stranger.get(`/api/v1/me/orders/${order.id}`).expect(404);
  });

  it('are placed once for one key, however often it is sent', async () => {
    const product = await sold(9);
    const { browser, address } = await customer();
    await fill(browser, [product, 1]);
    const order = { addressId: address.id, paymentMethod: 'cash_on_delivery', total: 1400 };
    const key = randomUUID();
    const answers = await Promise.all(Array.from({ length: 4 }, () => place(browser, order, key)));
    answers.push(await place(browser, order, key));
    expect(answers.map(({ status }) => status)).toEqual([201, 201, 201, 201, 201]);
    expect(new Set(answers.map(({ body }) => (body as Order).id)).size).toBe(1);
    expect(await stockOf(product)).toBe(8);
  });

  it('are placed by exactly one of many who want the last one', async () => {
    const [last, plenty] = [await sold(1), await sold(50)];
    const people = await Promise.all(Array.from({ length: 6 }, customer));
    await Promise.all(
      people.map(({ browser }, index) =>
        // Half of them the other way round: nobody may wait for somebody who waits for them.
        index % 2 === 0
          ? fill(browser, [last, 1], [plenty, 1])
          : fill(browser, [plenty, 1], [last, 1]),
      ),
    );
    const answers = await Promise.all(
      people.map(({ browser, address }) =>
        place(browser, {
          addressId: address.id,
          paymentMethod: 'cash_on_delivery',
          total: 2400,
        }),
      ),
    );
    expect(answers.filter(({ status }) => status === 201)).toHaveLength(1);
    const others = answers.filter(({ status }) => status !== 201);
    expect(others.map(refusal)).toEqual(others.map(() => [409, 'cart_changed']));
    expect([await stockOf(last), await stockOf(plenty)]).toEqual([0, 49]);
  });

  it('are not placed for another price, place or payment than was shown', async () => {
    const product = await sold(5);
    const { browser, address } = await customer();
    const order = { addressId: address.id, paymentMethod: 'cash_on_delivery', total: 1400 };
    expect(refusal(await place(browser, order))).toEqual([409, 'cart_empty']);
    await fill(browser, [product, 1]);

    await edit(shop.browser, product, { price: 1100 }).expect(200);
    expect(refusal(await place(browser, order))).toEqual([409, 'total_changed']);
    const unknown = await place(browser, { ...order, total: 1500, paymentMethod: 'shells' });
    expect(refusal(unknown)).toEqual([409, 'payment_unavailable']);

    const other = await customer();
    const theirs = await place(browser, { ...order, total: 1500, addressId: other.address.id });
    expect(refusal(theirs)).toEqual([404, 'not_found']);

    const near = await sendsFrom(await addShop(api), { countryFee: null });
    await fill(browser, [await sold(5, 1000, near), 1]);
    const far = await addAddress(browser, { city: 'Sfax', region: 'TN-61' });
    expect(await quote(browser, far)).toMatchObject({
      problem: 'not_delivered',
      parcels: expect.arrayContaining([
        expect.objectContaining({
          shop: { slug: near.slug, name: expect.any(String) as string },
          shipping: null,
        }),
      ]) as unknown[],
    });
    const nowhere = await place(browser, { ...order, total: 3000, addressId: far.id });
    expect(refusal(nowhere)).toEqual([409, 'not_delivered']);
    expect(await stockOf(product)).toBe(5);
  });

  it('are sent by each shop on its own, and paid with the last parcel', async () => {
    const other = await sendsFrom(await addShop(api), { region: 'TN-61', city: 'Sfax' });
    const [one, two] = [await sold(5), await sold(5, 2000, other)];
    const { browser, address } = await customer();
    await fill(browser, [one, 1], [two, 3]);
    const order = await buy(browser, address);
    expect(order).toMatchObject({ subtotal: { amount: 7000 }, shipping: { amount: 1300 } });
    const [mine] = await partsOf(shop);
    const [theirs, ...more] = await partsOf(other);
    if (!mine || !theirs) throw new Error('A shop does not see its part of the order.');
    expect(more).toEqual([]);
    expect(theirs).toMatchObject({ orderId: order.id, total: { amount: 6900 }, status: 'pending' });

    expect(refusal(await act(shop.browser, theirs.id, 'confirm'))).toEqual([404, 'not_found']);
    expect(refusal(await act(shop.browser, mine.id, 'ship'))).toEqual([409, 'invalid_transition']);
    for (const action of ['confirm', 'ship']) {
      await act(shop.browser, mine.id, action).expect(200);
    }
    expect(refusal(await act(shop.browser, mine.id, 'cancel'))).toEqual([
      409,
      'invalid_transition',
    ]);
    const statuses = async () => {
      const { parcels, paymentStatus } = await read(browser, order);
      const status = (id: string) => parcels.find((parcel) => parcel.id === id)?.status;
      return [status(mine.id), status(theirs.id), paymentStatus];
    };
    expect(await statuses()).toEqual(['shipped', 'pending', 'to_collect']);
    expect(refusal(await browser.post(`/api/v1/me/orders/${order.id}/cancel`))).toEqual([
      409,
      'invalid_transition',
    ]);

    await act(shop.browser, mine.id, 'deliver').expect(200);
    expect(await statuses()).toEqual(['delivered', 'pending', 'to_collect']);
    await act(staff, theirs.id, 'cancel').expect(200);
    expect(await statuses()).toEqual(['delivered', 'cancelled', 'paid']);
    expect((await read(browser, order)).cancelled.amount).toBe(6900);
    expect([await stockOf(one), await stockOf(two)]).toEqual([4, 5]);
  });

  it('move once when two people press at the same moment', async () => {
    const product = await sold(5);
    const { browser, address } = await customer();
    await fill(browser, [product, 2]);
    const { parcels } = await buy(browser, address);
    const id = parcels[0]?.id ?? '';
    const answers = await Promise.all([
      act(staff, id, 'cancel'),
      act(shop.browser, id, 'cancel'),
      act(shop.browser, id, 'cancel'),
    ]);
    expect(answers.map(({ status }) => status).sort((a, b) => a - b)).toEqual([200, 409, 409]);
    expect(await stockOf(product)).toBe(5);
  });

  it('are cancelled by the customer until a shop begins', async () => {
    const product = await sold(5);
    const { browser, address } = await customer();
    await fill(browser, [product, 2]);
    const order = await buy(browser, address);
    expect(order.canBeCancelled).toBe(true);
    const cancelled = await browser.post(`/api/v1/me/orders/${order.id}/cancel`).expect(200);
    expect(cancelled.body).toMatchObject({
      paymentStatus: 'cancelled',
      canBeCancelled: false,
      cancelled: { amount: 2400 },
    });
    expect(await stockOf(product)).toBe(5);
    const movements = await runSql(
      api.database.url,
      `select change from stock_movements where product_id = '${product.id}' order by id`,
    );
    expect(movements).toEqual([{ change: -2 }, { change: 2 }]);
  });

  it('by bank transfer wait for the money', async () => {
    const product = await sold(5);
    const { browser, address } = await customer();
    await fill(browser, [product, 1]);
    const order = await buy(browser, address, 'bank_transfer');
    expect(order).toMatchObject({ paymentStatus: 'unpaid', paymentInstructions: DETAILS });
    const id = order.parcels[0]?.id ?? '';
    expect(refusal(await act(shop.browser, id, 'confirm'))).toEqual([409, 'awaiting_payment']);

    const confirm = () => staff.post(`/api/v1/orders/${order.id}/confirm-payment`);
    const paid = await confirm().expect(200);
    expect(paid.body).toMatchObject({
      paymentStatus: 'paid',
      paymentInstructions: null,
      payBy: null,
    });
    expect(refusal(await confirm())).toEqual([409, 'invalid_transition']);
    await act(shop.browser, id, 'confirm').expect(200);
  });

  it('are found by what is to be done with them, and by their number', async () => {
    const mine = await sendsFrom(await addShop(api));
    const product = await sold(9, 1000, mine);
    const { browser, address } = await customer();
    const orders: Order[] = [];
    for (const method of ['cash_on_delivery', 'bank_transfer', 'cash_on_delivery']) {
      await fill(browser, [product, 1]);
      orders.push(await buy(browser, address, method));
    }
    const [open, awaiting, sent] = orders as [Order, Order, Order];
    await act(mine.browser, sent.parcels[0]?.id ?? '', 'confirm').expect(200);

    const find = async (query: string) => {
      const response = await mine.browser.get(`/api/v1/seller-orders?${query}`).expect(200);
      return pageSchema(sellerOrderSchema)
        .parse(response.body)
        .items.map(({ number }) => number);
    };
    expect(await find('state=pending')).toEqual([open.number]);
    expect(await find('state=awaiting_payment')).toEqual([awaiting.number]);
    expect(await find('state=confirmed')).toEqual([sent.number]);
    expect(await find(`q=${sent.number.toLowerCase()}`)).toEqual([sent.number]);
    const counts = await mine.browser.get('/api/v1/reports/orders').expect(200);
    expect(orderCountsSchema.parse(counts.body).items).toEqual([
      { state: 'awaiting_payment', count: 1 },
      { state: 'pending', count: 1 },
      { state: 'confirmed', count: 1 },
      { state: 'shipped', count: 0 },
      { state: 'delivered', count: 0 },
      { state: 'cancelled', count: 0 },
    ]);
    expect((await staff.get(`/api/v1/orders/${open.id}`).expect(200)).body).toMatchObject({
      number: open.number,
      total: open.total,
    });
  });

  it('are added up by day and by shop, each shop seeing its own', async () => {
    const both = await Promise.all([addShop(api), addShop(api)]);
    const [first, second] = [await sendsFrom(both[0]), await sendsFrom(both[1])];
    const { browser, address } = await customer();
    const products = [await sold(9, 1000, first), await sold(9, 5000, second)] as const;
    await fill(browser, [products[0], 2], [products[1], 1]);
    const early = await buy(browser, address);
    await fill(browser, [products[0], 1]);
    const late = await buy(browser, address);
    await fill(browser, [products[0], 1]);
    const dropped = await buy(browser, address);
    await browser.post(`/api/v1/me/orders/${dropped.id}/cancel`).expect(200);
    for (const action of ['confirm', 'ship', 'deliver']) {
      await act(first.browser, late.parcels[0]?.id ?? '', action).expect(200);
    }
    // The first minute of the 10th in Paris is still the 9th in London.
    const place = (id: string, at: string) =>
      runSql(
        api.database.url,
        `update seller_orders set created_at = '${at}' where order_id = '${id}'`,
      );
    await place(early.id, '2025-03-09T23:01:00Z');
    await place(late.id, '2025-03-11T22:59:00Z');
    await place(dropped.id, '2025-03-10T12:00:00Z');

    const read = async (reader: TestAgent, from: string, to: string) => {
      const response = await reader.get(`/api/v1/reports/sales?from=${from}&to=${to}`).expect(200);
      return salesSchema.parse(response.body);
    };
    const EUR = (amount: number) => ({ amount, currency: 'EUR' });
    expect(await read(first.browser, '2025-03-09', '2025-03-12')).toEqual({
      days: [
        { day: '2025-03-09', orders: 0, sold: EUR(0) },
        { day: '2025-03-10', orders: 1, sold: EUR(2400) },
        { day: '2025-03-11', orders: 1, sold: EUR(1400) },
        { day: '2025-03-12', orders: 0, sold: EUR(0) },
      ],
      shops: [
        {
          ...{ sellerId: first.id, name: `The ${first.slug}`, orders: 2 },
          ...{ sold: EUR(3800), paid: EUR(1400) },
        },
      ],
    });
    const all = await read(staff, '2025-03-10', '2025-03-11');
    expect(all.shops.map(({ sellerId, sold: sum }) => [sellerId, sum.amount])).toEqual([
      [second.id, 5400],
      [first.id, 3800],
    ]);
    expect(all.days.map(({ orders }) => orders)).toEqual([1, 1]);
    for (const query of ['from=2025-03-10&to=2025-03-09', 'from=2024-01-01&to=2025-03-09']) {
      const refused = await staff.get(`/api/v1/reports/sales?${query}`);
      expect(refusal(refused)).toEqual([400, 'validation_failed']);
    }
  });

  it('are given up when the money does not come', async () => {
    const product = await sold(5);
    const people = await Promise.all([customer(), customer()]);
    const orders: Order[] = [];
    for (const { browser, address } of people) {
      await fill(browser, [product, 1]);
      orders.push(await buy(browser, address, 'bank_transfer'));
    }
    const [late, early] = orders as [Order, Order];
    await runSql(
      api.database.url,
      `update orders set pay_by = now() - interval '20 minutes' where id = '${late.id}'`,
    );
    await api.app.get(Jobs).send(defineJob('order_expiry', z.object({})), {});
    await expect
      .poll(async () => (await read(people[0].browser, late)).paymentStatus)
      .toBe('cancelled');
    expect((await read(people[1].browser, early)).paymentStatus).toBe('unpaid');
    expect(await stockOf(product)).toBe(4);
  });

  it('outlive the account, and lose the name and the address when they are old', async () => {
    const product = await sold(5);
    const { browser, address } = await customer();
    await fill(browser, [product, 1]);
    const { id, number, parcels } = await buy(browser, address);
    const copy = await browser.get('/api/v1/me/export').expect(200);
    expect(copy.body).toMatchObject({ addresses: [{ id: address.id }], orders: [{ number }] });
    await browser.post('/api/v1/me/delete').expect(204);

    const path = `/api/v1/seller-orders/${parcels[0]?.id ?? ''}`;
    const seen = async () =>
      sellerOrderSchema.parse((await shop.browser.get(path).expect(200)).body);
    expect(await seen()).toMatchObject({ number, delivery: { name: address.name } });

    const forget = () => api.app.get(Jobs).send(defineJob('order_retention', z.object({})), {});
    await runSql(
      api.database.url,
      `update orders set created_at = now() - interval '11 years' where id = '${id}'`,
    );
    await forget();
    await expect.poll(async () => (await seen()).delivery).toBeNull();
  });
});

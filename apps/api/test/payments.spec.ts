import {
  IDEMPOTENCY_KEY_HEADER,
  orderSchema,
  pageSchema,
  paymentPageSchema,
  problemSchema,
  refundSchema,
  type Address,
  type Order,
  type Product,
} from '@el-marchi/contracts';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent.js';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as z from 'zod';
import { defineJob } from '../src/platform/jobs/job.js';
import { Jobs } from '../src/platform/jobs/jobs.service.js';
import { startTestApp, type TestApp } from './support/app.js';
import { addCategory, addProduct, addShop, type Shelf, type Shop } from './support/catalog.js';
import {
  KonnectGateway,
  StripeGateway,
  useGateways,
  type Gateway,
  type Message,
} from './support/gateways.js';
import { addAddress, buy, fill, quote, sendsFrom } from './support/orders.js';
import { addPerson, signedIn } from './support/people.js';
import { runSql } from './support/postgres.js';

const PROVIDERS = ['stripe', 'konnect'] as const;

const refusal = (response: { status: number; body: unknown }) => [
  response.status,
  problemSchema.parse(response.body).code,
];

describe('paying online', () => {
  const gateways = new Map<string, Gateway>();
  let api: TestApp;
  let staff: TestAgent;
  let shops: readonly [Shop, Shop];
  let shelf: Shelf;

  const open = async (env: object = {}): Promise<TestApp> => {
    useGateways([...gateways.values()]);
    return startTestApp({
      env: {
        TRUST_PROXY: '1',
        STORE_COUNTRY: 'TN',
        PAYMENT_PROVIDERS: 'manual,stripe,konnect',
        ...env,
      },
    });
  };

  beforeAll(async () => {
    const stripe = await StripeGateway.start();
    for (const gateway of [stripe, new KonnectGateway()]) gateways.set(gateway.id, gateway);
    api = await open();
    staff = await signedIn(api, await addPerson(api, 'manager'));
    shops = [await sendsFrom(await addShop(api)), await sendsFrom(await addShop(api))];
    shelf = await addCategory(staff);
  });

  afterAll(async () => {
    await api.close();
    vi.unstubAllGlobals();
  });

  const run = (name: string) => api.app.get(Jobs).send(defineJob(name, z.object({})), {});
  const sold = (shop = shops[0]): Promise<Product> =>
    addProduct(shop, shelf, { stock: 5, price: 1000 });
  const stockOf = async ({ id }: Product): Promise<number> =>
    ((await staff.get(`/api/v1/products/${id}`).expect(200)).body as Product).stock;
  const customer = async (): Promise<{ browser: TestAgent; address: Address }> => {
    const browser = await signedIn(api, await addPerson(api));
    return { browser, address: await addAddress(browser) };
  };
  const refundsOf = async ({ id }: Order) => {
    const response = await staff.get(`/api/v1/refunds?orderId=${id}`).expect(200);
    return pageSchema(refundSchema).parse(response.body).items;
  };

  /** A provider knows nothing of our pages. */
  const deliver = (id: string, { method, query, headers, body }: Message) => {
    const path = `/api/v1/payments/webhooks/${id}`;
    const asked = request(api.app.getHttpServer())[method](path);
    return asked
      .query(query ?? {})
      .set(headers ?? {})
      .send(body);
  };

  it('needs what the provider needs, before the store opens', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', '');
    const start = startTestApp({ env: { PAYMENT_PROVIDERS: 'stripe' } });
    await expect(start).rejects.toThrow('STRIPE_SECRET_KEY');
  });

  it.each([
    ['EUR', ['stripe', 'konnect']],
    ['TND', ['konnect']],
    ['JPY', ['stripe']],
    ['ISK', []],
  ])('is offered where the provider takes %s', async (currency, expected) => {
    const abroad = await open({ STORE_CURRENCY: currency });
    try {
      const shop = await sendsFrom(await addShop(abroad));
      const keeper = await signedIn(abroad, await addPerson(abroad, 'manager'));
      const product = await addProduct(shop, await addCategory(keeper), { stock: 5, price: 1000 });
      const browser = await signedIn(abroad, await addPerson(abroad));
      const address = await addAddress(browser);
      await fill(browser, [product, 1]);
      const { paymentMethods } = await quote(browser, address);
      expect(paymentMethods.filter((one) => gateways.has(one))).toEqual(expected);
    } finally {
      await abroad.close();
    }
  });

  describe.each(PROVIDERS)('with %s', (id) => {
    let gateway: Gateway;
    beforeEach(() => {
      const found = gateways.get(id);
      if (!found) throw new Error(`There is no stand-in for ${id}`);
      gateway = found;
      gateway.isDown = false;
    });

    const ordered = async (...products: Product[]) => {
      const { browser, address } = await customer();
      const all = products.length > 0 ? products : [await sold()];
      await fill(browser, ...all.map((product) => [product, 1] as const));
      const order = await buy(browser, address, id);
      const start = () => browser.post(`/api/v1/me/orders/${order.id}/pay`);
      const read = async (): Promise<Order> =>
        orderSchema.parse((await browser.get(`/api/v1/me/orders/${order.id}`).expect(200)).body);
      const status = async () => (await read()).paymentStatus;
      const pageOf = async () => paymentPageSchema.parse((await start().expect(200)).body).url;
      return { browser, order, start, read, status, pageOf };
    };
    const paid = async (...products: Product[]) => {
      const one = await ordered(...products);
      const ref = gateway.pay(await one.pageOf());
      await deliver(id, gateway.message(ref));
      expect(await one.status()).toBe('paid');
      return { ...one, ref };
    };

    it('sends the customer to one page, for the whole sum', async () => {
      const { order, pageOf, read } = await ordered();
      expect(order).toMatchObject({ paymentStatus: 'unpaid', canBePaid: true });

      const url = await pageOf();
      expect(await pageOf()).toBe(url);
      const payment = gateway.payments.get(url.split('/').at(-1) ?? '');
      expect(payment?.amount).toBe(order.total.amount);
      expect(JSON.stringify(payment?.fields)).toContain(order.id);
      expect((await read()).paymentStatus).toBe('unpaid');
    });

    it('believes the provider, once, however often it says so', async () => {
      const { pageOf, read, order } = await ordered();
      const ref = gateway.pay(await pageOf());
      const message = gateway.message(ref);
      const answers = await Promise.all([1, 2, 3].map(() => deliver(id, message)));
      answers.push(await deliver(id, message));

      expect(answers.every(({ status }) => status < 400)).toBe(true);
      expect(await read()).toMatchObject({ paymentStatus: 'paid', canBePaid: false });
      expect(await refundsOf(order)).toEqual([]);
    });

    it('believes no stranger', async () => {
      const { pageOf, status } = await ordered();
      const ref = (await pageOf()).split('/').at(-1) ?? '';
      const answer = await deliver(id, gateway.forged(ref));

      if (id === 'stripe') expect(refusal(answer)).toEqual([400, 'invalid_webhook']);
      expect(await status()).toBe('unpaid');
      expect((await deliver(id, gateway.message('unknown'))).status).toBeLessThan(400);
    });

    it('is not done by coming back, and is found by the job when no message came', async () => {
      const { pageOf, status, browser, order } = await ordered();
      gateway.pay(await pageOf());
      await browser.get(`/api/v1/me/orders/${order.id}?returned=true`);
      expect(await status()).toBe('unpaid');
      expect(refusal(await staff.post(`/api/v1/orders/${order.id}/confirm-payment`))).toEqual([
        409,
        'invalid_transition',
      ]);

      await run('payment_reconciliation');
      await expect.poll(status).toBe('paid');
    });

    it('counts only when it is the sum that was asked for', async () => {
      const { pageOf, status } = await ordered();
      const ref = gateway.pay(await pageOf(), 1);
      expect((await deliver(id, gateway.message(ref))).status).toBeLessThan(400);
      expect(await status()).toBe('unpaid');
    });

    it('waits for a provider that is out of reach', async () => {
      const { pageOf, start, status } = await ordered();
      gateway.isDown = true;
      expect(refusal(await start())).toEqual([503, 'payment_provider_unavailable']);
      gateway.isDown = false;
      const ref = gateway.pay(await pageOf());
      gateway.isDown = true;
      const answer = await deliver(id, gateway.message(ref));
      // A server is told to come again; a customer is sent on to the order.
      expect(answer.status).toBe(id === 'stripe' ? 503 : 303);
      expect(await status()).toBe('unpaid');
      gateway.isDown = false;
      await deliver(id, gateway.message(ref));
      expect(await status()).toBe('paid');
    });

    it('goes back when it came after the order was given up', async () => {
      const product = await sold();
      const { pageOf, status, start, order } = await ordered(product);
      const ref = gateway.pay(await pageOf());
      const passed = `update orders set pay_by = now() - interval '20 minutes' where id = '${order.id}'`;
      await runSql(api.database.url, passed);
      expect(refusal(await start())).toEqual([409, 'invalid_transition']);
      await run('order_expiry');
      await expect.poll(status).toBe('cancelled');
      expect(await stockOf(product)).toBe(5);

      await deliver(id, gateway.message(ref));
      await expect
        .poll(() => refundsOf(order))
        .toMatchObject([
          { reason: 'late', amount: order.total, status: gateway.canRefund ? 'done' : 'by_hand' },
        ]);
      expect(gateway.refundedOf(ref)).toBe(gateway.canRefund ? order.total.amount : 0);
      expect(await stockOf(product)).toBe(5);
    });

    it('goes back for what is cancelled, by a shop and then by the customer', async () => {
      const { order, read, browser, ref } = await paid(await sold(), await sold(shops[1]));
      const [first, second] = await Promise.all(
        shops.map(async ({ browser: shop }) => {
          const { items } = (await shop.get('/api/v1/seller-orders').expect(200)).body as {
            items: { id: string; number: string }[];
          };
          return items.find(({ number }) => number === order.number)?.id ?? '';
        }),
      );
      await shops[0].browser.post(`/api/v1/seller-orders/${first ?? ''}/cancel`).expect(200);
      const sum = order.parcels.find(({ id: parcel }) => parcel === first)?.total.amount ?? 0;
      const confirmAll = async () => {
        for (const refund of await refundsOf(order)) {
          if (refund.status !== 'by_hand') continue;
          await staff.post(`/api/v1/refunds/${refund.id}/confirm`).expect(200);
          const again = await staff.post(`/api/v1/refunds/${refund.id}/confirm`);
          expect(refusal(again)).toEqual([409, 'invalid_transition']);
        }
      };
      await expect.poll(async () => (await refundsOf(order)).length).toBe(1);
      await confirmAll();
      await expect.poll(async () => (await read()).refunded.amount).toBe(sum);
      expect(await read()).toMatchObject({ paymentStatus: 'paid', canBeCancelled: true });

      await browser.post(`/api/v1/me/orders/${order.id}/cancel`).expect(200);
      expect((await read()).canBeCancelled).toBe(false);
      await expect.poll(async () => (await refundsOf(order)).length).toBe(2);
      await confirmAll();
      await expect.poll(async () => (await read()).paymentStatus).toBe('refunded');
      expect((await read()).refunded).toEqual(order.total);
      if (gateway.canRefund) expect(gateway.refundedOf(ref)).toBe(order.total.amount);
      expect(second).not.toBe('');
    });

    it('goes back in parts, never more than was paid', async () => {
      const { order } = await paid();
      const refund = (amount: number, key: string = randomUUID()) =>
        staff
          .post(`/api/v1/orders/${order.id}/refunds`)
          .set(IDEMPOTENCY_KEY_HEADER, key)
          .send({ amount });
      const key = randomUUID();
      await refund(300, key).expect(201);
      await refund(300, key);
      expect(await refundsOf(order)).toHaveLength(1);

      const rest = order.total.amount - 300;
      expect(refusal(await refund(rest + 1))).toEqual([409, 'refund_too_large']);
      const both = await Promise.all([refund(rest), refund(rest)]);
      expect(both.map(({ status }) => status).sort((a, b) => a - b)).toEqual([201, 409]);
    });

    it('is asked for before it is given back', async () => {
      const { order } = await ordered();
      const response = await staff
        .post(`/api/v1/orders/${order.id}/refunds`)
        .set(IDEMPOTENCY_KEY_HEADER, randomUUID())
        .send({ amount: 1 });
      expect(refusal(response)).toEqual([409, 'not_paid']);
    });
  });
});

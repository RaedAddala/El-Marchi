import {
  IDEMPOTENCY_KEY_HEADER,
  orderSchema,
  quoteSchema,
  type Address,
  type Order,
  type PlaceOrder,
  type Product,
  type Quote,
  type SetShippingTerms,
} from '@el-marchi/contracts';
import { randomUUID } from 'node:crypto';
import type TestAgent from 'supertest/lib/agent.js';
import type { Shop } from './catalog.js';

/** Of `TN`, the country these tests take. */
export const TERMS: SetShippingTerms = {
  region: 'TN-11',
  city: 'Tunis',
  cityFee: 400,
  regionFee: 700,
  countryFee: 900,
};

export async function sendsFrom(shop: Shop, terms: Partial<SetShippingTerms> = {}): Promise<Shop> {
  await shop.browser
    .patch(`/api/v1/sellers/${shop.id}/shipping`)
    .send({ ...TERMS, ...terms })
    .expect(200);
  return shop;
}

export async function addAddress(browser: TestAgent, change: object = {}): Promise<Address> {
  const response = await browser
    .post('/api/v1/me/addresses')
    .send({
      name: 'Leïla Ben Youssef',
      phone: '+21620123456',
      line1: '12, rue de Marseille',
      city: 'Tunis',
      region: 'TN-11',
      ...change,
    })
    .expect(201);
  return response.body as Address;
}

export async function fill(
  browser: TestAgent,
  ...products: readonly (readonly [product: Product, quantity: number])[]
): Promise<void> {
  for (const [{ id: productId }, quantity] of products) {
    await browser.post('/api/v1/cart/lines').send({ productId, quantity }).expect(200);
  }
}

export async function quote(browser: TestAgent, { id }: Address): Promise<Quote> {
  const response = await browser.get('/api/v1/me/checkout').query({ addressId: id }).expect(200);
  return quoteSchema.parse(response.body);
}

export const place = (browser: TestAgent, order: PlaceOrder, key: string = randomUUID()) =>
  browser.post('/api/v1/me/orders').set(IDEMPOTENCY_KEY_HEADER, key).send(order);

/** What is in the cart, at the price the customer is shown. */
export async function buy(
  browser: TestAgent,
  address: Address,
  paymentMethod = 'cash_on_delivery',
): Promise<Order> {
  const { total } = await quote(browser, address);
  const order = { addressId: address.id, paymentMethod, total: total.amount };
  return orderSchema.parse((await place(browser, order).expect(201)).body);
}

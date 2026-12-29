import {
  IDEMPOTENCY_KEY_HEADER,
  orderSchema,
  placedOrderSchema,
  quoteSchema,
  type Address,
  type Created,
  type Order,
  type PlaceOrder,
  type Product,
  type Quote,
  type ShippingTerms,
} from '@el-marchi/contracts';
import { randomUUID } from 'node:crypto';
import type TestAgent from 'supertest/lib/agent.js';
import type { TestApp } from './app.js';
import type { Shop } from './catalog.js';
import { addPerson, signedIn } from './people.js';

const TERMS: ShippingTerms = {
  region: 'TN-11',
  city: 'Tunis',
  cityFee: 400,
  regionFee: 700,
  countryFee: 900,
};

export async function sendsFrom(shop: Shop, terms: Partial<ShippingTerms> = {}): Promise<Shop> {
  await shop.browser
    .patch(`/api/v1/sellers/${shop.id}/shipping`)
    .send({ ...TERMS, ...terms })
    .expect(200);
  return shop;
}

export async function addAddress(browser: TestAgent, change: object = {}): Promise<Address> {
  const address = {
    name: 'Leïla Ben Youssef',
    phone: '+21620123456',
    line1: '12, rue de Marseille',
    line2: null,
    city: 'Tunis',
    region: 'TN-11',
    postalCode: null,
    ...change,
  };
  const created = await browser.post('/api/v1/me/addresses').send(address).expect(201);
  return { ...address, ...(created.body as Created) };
}

export interface Customer {
  readonly browser: TestAgent;
  readonly address: Address;
}

export async function addCustomer(api: TestApp): Promise<Customer> {
  const browser = await signedIn(api, await addPerson(api));
  return { browser, address: await addAddress(browser) };
}

export const readOrder = async (browser: TestAgent, { id }: Pick<Order, 'id'>): Promise<Order> =>
  orderSchema.parse((await browser.get(`/api/v1/me/orders/${id}`).expect(200)).body);

export async function stockOf(staff: TestAgent, { id }: Product): Promise<number> {
  return ((await staff.get(`/api/v1/products/${id}`).expect(200)).body as Product).stock;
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

export async function buy(
  browser: TestAgent,
  address: Address,
  paymentMethod = 'cash_on_delivery',
): Promise<Order> {
  const { total } = await quote(browser, address);
  const order = { addressId: address.id, paymentMethod, total: total.amount };
  const placed = await place(browser, order).expect(201);
  return readOrder(browser, placedOrderSchema.parse(placed.body));
}

export const totalOf = ({ items, shipping }: Order['parcels'][number]): number =>
  items.reduce((sum, { total }) => sum + total.amount, shipping.amount);

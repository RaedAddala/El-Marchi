import { cartSchema, problemSchema, type Cart, type Product } from '@el-marchi/contracts';
import type TestAgent from 'supertest/lib/agent.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp, type TestApp } from './support/app.js';
import {
  addCategory,
  addProduct,
  addShop,
  edit,
  type Shelf,
  type Shop,
} from './support/catalog.js';
import { addPerson, PASSWORD, signedIn } from './support/people.js';
import { runSql } from './support/postgres.js';

describe('the cart', () => {
  let api: TestApp;
  let staff: TestAgent;
  let shop: Shop;
  let shelf: Shelf;

  beforeAll(async () => {
    api = await startTestApp({ env: { TRUST_PROXY: '1' } });
    staff = await signedIn(api, await addPerson(api, 'manager'));
    shop = await addShop(api);
    shelf = await addCategory(staff);
  });

  afterAll(async () => {
    await api.close();
  });

  const sold = (stock: number, price = 1000): Promise<Product> =>
    addProduct(shop, shelf, { stock, price });
  const add = (browser: TestAgent, { id }: Product, quantity = 1) =>
    browser.post('/api/v1/cart/lines').send({ productId: id, quantity });
  const cartOf = async (browser: TestAgent): Promise<Cart> =>
    cartSchema.parse((await browser.get('/api/v1/cart').expect(200)).body);
  const quantities = ({ lines }: Cart) => lines.map(({ quantity }) => quantity);
  const signIn = async (browser: TestAgent) => {
    const person = await addPerson(api);
    await browser
      .post('/api/v1/auth/login')
      .send({ email: person.email, password: PASSWORD })
      .expect(200);
    return person;
  };

  it('is there from the first product on, and nobody else opens it', async () => {
    const product = await sold(5, 1250);
    const guest = api.browser();
    const before = await guest.get('/api/v1/cart').expect(200);
    expect(before.headers['set-cookie']).toBeUndefined();

    const response = await add(guest, product, 2).expect(200);
    expect(String(response.headers['set-cookie'])).toMatch(/^cart=[\w-]{43};.*HttpOnly/);
    expect(cartSchema.parse(response.body)).toMatchObject({
      count: 2,
      total: { amount: 2500 },
      lines: [{ product: { id: product.id }, quantity: 2, isAvailable: true, previousPrice: null }],
    });
    expect((await cartOf(guest)).count).toBe(2);
    expect((await cartOf(api.browser())).lines).toEqual([]);

    const stranger = api.browser();
    const planted = await stranger
      .post('/api/v1/cart/lines')
      .set('Cookie', 'cart=planted-by-somebody')
      .send({ productId: product.id, quantity: 1 })
      .expect(200);
    expect(String(planted.headers['set-cookie'])).not.toContain('planted-by-somebody');
  });

  it('counts two clicks at the same moment twice', async () => {
    const product = await sold(50);
    const guest = api.browser();
    await add(guest, product).expect(200);
    await Promise.all(Array.from({ length: 5 }, () => add(guest, product).expect(200)));
    expect(quantities(await cartOf(guest))).toEqual([6]);
  });

  it('holds no more than there is, and says how many that is', async () => {
    const product = await sold(3);
    const guest = api.browser();
    await add(guest, product, 2).expect(200);
    const refused = await add(guest, product, 2).expect(409);
    expect(problemSchema.parse(refused.body)).toMatchObject({
      code: 'not_enough_stock',
      params: { available: 3 },
    });

    const line = `/api/v1/cart/lines/${product.id}`;
    await guest.patch(line).send({ quantity: 3 }).expect(200);
    await guest.patch(line).send({ quantity: 3 }).expect(200);
    await guest.patch(line).send({ quantity: 0 }).expect(400);
    expect(quantities(await cartOf(guest))).toEqual([3]);
    await guest.delete(line).expect(200);
    expect((await cartOf(guest)).lines).toEqual([]);
  });

  it('says when a price has changed, and does not count what is gone', async () => {
    const [dearer, gone] = [await sold(9, 1000), await sold(9, 400)];
    const guest = api.browser();
    await add(guest, dearer).expect(200);
    await add(guest, gone).expect(200);
    const changed = (await edit(staff, dearer, { price: 1500 }).expect(200)).body as Product;
    await staff.post(`/api/v1/products/${gone.id}/unpublish`).expect(200);

    const cart = await cartOf(guest);
    expect(cart).toMatchObject({ count: 1, total: { amount: 1500 } });
    expect(cart.lines[0]).toMatchObject({ previousPrice: { amount: 1000 } });
    expect(cart.lines[1]).toMatchObject({ isAvailable: false, product: { name: gone.name } });
    const refused = await add(guest, gone).expect(409);
    expect(problemSchema.parse(refused.body).code).toBe('not_on_sale');

    await add(guest, changed).expect(200);
    expect((await cartOf(guest)).lines[0]?.previousPrice).toBeNull();
  });

  it('goes to the account at sign-in, once', async () => {
    const [both, own, guests] = [await sold(5), await sold(5), await sold(5)];
    const browser = api.browser();
    const person = await signIn(browser);
    await add(browser, both, 3).expect(200);
    await add(browser, own).expect(200);
    await browser.post('/api/v1/auth/logout').expect(204);
    expect((await cartOf(browser)).lines).toEqual([]);

    await add(browser, both, 4).expect(200);
    await add(browser, guests, 2).expect(200);
    await browser
      .post('/api/v1/auth/login')
      .send({ email: person.email, password: PASSWORD })
      .expect(200);
    expect(await cartOf(browser)).toMatchObject({ hasGuestCart: true, count: 4 });

    const merged = cartSchema.parse((await browser.post('/api/v1/cart/merge').expect(200)).body);
    expect(quantities(merged)).toEqual([5, 1, 2]);
    expect(merged.hasGuestCart).toBe(false);
    await browser.delete(`/api/v1/cart/lines/${guests.id}`).expect(200);
    await browser.post('/api/v1/cart/merge').expect(200);
    expect(await cartOf(browser)).toMatchObject({ count: 6, hasGuestCart: false });
    expect(
      await runSql(api.database.url, 'select 1 from carts where token_hash is null'),
    ).toHaveLength(1);

    await browser.delete('/api/v1/cart').expect(200);
    expect((await cartOf(browser)).lines).toEqual([]);
  });

  it('is forgotten with the products that are deleted, and when nobody comes back', async () => {
    const product = await sold(5);
    const guest = api.browser();
    await add(guest, product).expect(200);
    await runSql(api.database.url, `update carts set expires_at = now() where user_id is null`);
    expect((await cartOf(guest)).lines).toEqual([]);
    await add(guest, product).expect(200);
    expect(quantities(await cartOf(guest))).toEqual([1]);
  });
});

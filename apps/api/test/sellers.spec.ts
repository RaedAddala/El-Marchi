import {
  pageSchema,
  problemSchema,
  managedSellerSchema,
  sellerSchema,
  sellerSummarySchema,
  type Seller,
} from '@el-marchi/contracts';
import type TestAgent from 'supertest/lib/agent.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp, type TestApp } from './support/app.js';
import { addCategory, addProduct, edit, newSlug } from './support/catalog.js';
import { addPerson, signedIn, type Person } from './support/people.js';

const codeOf = (response: { body: unknown }): string => problemSchema.parse(response.body).code;

describe('the shops', () => {
  let api: TestApp;
  let staff: TestAgent;

  beforeAll(async () => {
    api = await startTestApp({ env: { TRUST_PROXY: '1' } });
    staff = await signedIn(api, await addPerson(api, 'manager'));
  });

  afterAll(async () => {
    await api.close();
  });

  const open = async (owner: Person, name = 'Chez Amina'): Promise<Seller> => {
    const response = await staff
      .post('/api/v1/sellers')
      .send({ ownerId: owner.id, name })
      .expect(201);
    return sellerSchema.parse(response.body);
  };
  const act = (id: string, verb: string) => staff.post(`/api/v1/sellers/${id}/${verb}`);
  const shown = async () => {
    const response = await api.http.get('/api/v1/sellers').expect(200);
    return pageSchema(sellerSummarySchema).parse(response.body).items;
  };

  it('are opened by staff, and make a seller of their owner', async () => {
    const owner = await addPerson(api);
    const browser = await signedIn(api, owner);
    await browser.get('/api/v1/products/managed').expect(403);

    const shop = await open(owner);
    expect(shop).toMatchObject({ ownerId: owner.id, slug: 'chez-amina', status: 'active' });
    await browser.get('/api/v1/products/managed').expect(200);

    const again = await staff.post('/api/v1/sellers').send({ ownerId: owner.id, name: 'Second' });
    expect([again.status, codeOf(again)]).toEqual([409, 'owns_another_shop']);
    const nobody = await staff.post('/api/v1/sellers').send({ ownerId: shop.id, name: 'Nobody' });
    expect([nobody.status, codeOf(nobody)]).toEqual([409, 'unknown_owner']);
  });

  it('get an address of their own when the name is taken or has no letters for one', async () => {
    const first = await open(await addPerson(api), 'Le Souk');
    const second = await open(await addPerson(api), 'Le Souk');
    const arabic = await open(await addPerson(api), 'دكان');
    expect(first.slug).toBe('le-souk');
    expect(second.slug).toMatch(/^le-souk-[0-9a-f]{6}$/);
    expect(arabic.slug).toMatch(/^shop-[0-9a-f]{6}$/);

    const taken = await staff.patch(`/api/v1/sellers/${second.id}`).send({ slug: first.slug });
    expect([taken.status, codeOf(taken)]).toEqual([409, 'slug_taken']);
  });

  it('are handed over, and the new owner sells there', async () => {
    const shop = await open(await addPerson(api), newSlug('Handed'));
    const next = await addPerson(api);
    const response = await staff
      .patch(`/api/v1/sellers/${shop.id}`)
      .send({ ownerId: next.id })
      .expect(200);
    expect(response.body).toMatchObject({ ownerId: next.id });
    await (await signedIn(api, next)).get('/api/v1/products/managed').expect(200);
  });

  it('are shown with what they have on sale, and not while they are suspended', async () => {
    const owner = await addPerson(api);
    const shop = await open(owner, newSlug('Shown'));
    expect((await shown()).some(({ slug }) => slug === shop.slug)).toBe(false);

    const category = await addCategory(staff);
    const seller = { ...shop, person: owner, browser: await signedIn(api, owner) };
    const { slug: sold } = await addProduct(seller, category);
    const empty = await addProduct(seller, category);
    await edit(staff, empty, { stock: 0 }).expect(200);
    expect(await shown()).toContainEqual({ slug: shop.slug, name: shop.name, products: 2 });
    const inStock = async (value: string) => {
      const response = await api.http
        .get(`/api/v1/products?seller=${shop.slug}&inStock=${value}`)
        .expect(200);
      return (response.body as { items: { slug: string }[] }).items.map(({ slug }) => slug);
    };
    expect(await inStock('true')).toEqual([sold]);
    expect(await inStock('false')).toEqual([empty.slug]);

    await act(shop.id, 'suspend').expect(200);
    expect(codeOf(await act(shop.id, 'suspend').expect(409))).toBe('invalid_transition');
    expect((await shown()).some(({ slug }) => slug === shop.slug)).toBe(false);
    await api.http.get(`/api/v1/products/by-slug/${sold}`).expect(404);
    const managed = await staff.get('/api/v1/sellers/managed?status=suspended').expect(200);
    expect(pageSchema(managedSellerSchema).parse(managed.body).items).toMatchObject([
      { id: shop.id, owner: { email: expect.stringContaining('@') as string } },
    ]);
    const one = await staff.get(`/api/v1/sellers/${shop.id}`).expect(200);
    expect(sellerSchema.parse(one.body)).toMatchObject({ status: 'suspended' });

    await act(shop.id, 'reopen').expect(200);
    await api.http.get(`/api/v1/products/by-slug/${sold}`).expect(200);
  });
});

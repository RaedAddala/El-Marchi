import type { Created, Product, UpdateProduct } from '@el-marchi/contracts';
import type TestAgent from 'supertest/lib/agent.js';
import { sellers } from '../../src/modules/catalog/catalog.schema.js';
import { Db } from '../../src/platform/db/db.js';
import type { TestApp } from './app.js';
import { addPerson, signedIn, type Person } from './people.js';

let made = 0;

export function newSlug(prefix: string): string {
  made += 1;
  return `${prefix}-${made}`;
}

export interface Shop {
  readonly id: string;
  readonly slug: string;
  readonly person: Person;
  readonly browser: TestAgent;
}

export async function addShop(api: TestApp): Promise<Shop> {
  const person = await addPerson(api, 'seller');
  const slug = newSlug('shop');
  const [row] = await api.app
    .get(Db)
    .tx.insert(sellers)
    .values({ ownerId: person.id, slug, name: `The ${slug}` })
    .returning({ id: sellers.id });
  if (!row) throw new Error('The shop was not added.');
  return { id: row.id, slug, person, browser: await signedIn(api, person) };
}

export interface Shelf {
  readonly id: string;
  readonly slug: string;
}

export async function addCategory(
  staff: TestAgent,
  names: Readonly<Record<string, string>> = { fr: 'Divers' },
  parentId: string | null = null,
): Promise<Shelf> {
  const slug = newSlug('category');
  const response = await staff
    .post('/api/v1/categories')
    .send({
      slug,
      parentId,
      names: Object.entries(names).map(([locale, name]) => ({ locale, name })),
    })
    .expect(201);
  return { id: (response.body as { id: string }).id, slug };
}

export async function addProduct(
  shop: Shop,
  category: Shelf,
  fields: object = {},
  isPublished = true,
): Promise<Product> {
  const created = await shop.browser
    .post('/api/v1/products')
    .send({
      categoryId: category.id,
      name: 'Lampe en laiton',
      description: 'Faite à la main',
      sourceLocale: 'fr',
      price: 4500,
      stock: 3,
      ...fields,
    })
    .expect(201);
  const path = `/api/v1/products/${(created.body as Created).id}`;
  if (isPublished) await shop.browser.post(`${path}/publish`).expect(200);
  return (await shop.browser.get(path).expect(200)).body as Product;
}

export const edit = (browser: TestAgent, product: Product, change: UpdateProduct) =>
  browser
    .patch(`/api/v1/products/${product.id}`)
    .set('If-Match', `"${product.version}"`)
    .send(change);

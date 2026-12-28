import {
  categoryTreeSchema,
  MAX_IMAGE_BYTES,
  problemSchema,
  suggestionsSchema,
  productDetailSchema,
  type Category,
  type ManagedProduct,
  type Page,
  type Product,
  type ProductImage,
  type ProductSummary,
  type RelatedProducts,
} from '@el-marchi/contracts';
import pg from 'pg';
import type TestAgent from 'supertest/lib/agent.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { startTestApp, type TestApp } from './support/app.js';
import {
  addCategory,
  addProduct,
  addShop,
  edit,
  newSlug,
  type Shelf,
  type Shop,
} from './support/catalog.js';
import { mailOn } from './support/mailbox.js';
import { addPerson, signedIn } from './support/people.js';
import { picture } from './support/images.js';
import { runSql } from './support/postgres.js';

const codeOf = (response: { body: unknown }): string => problemSchema.parse(response.body).code;

describe('the catalogue', () => {
  let api: TestApp;
  let staff: TestAgent;
  let shop: Shop;

  beforeAll(async () => {
    api = await startTestApp({ env: { TRUST_PROXY: '1' } });
    staff = await signedIn(api, await addPerson(api, 'manager'));
    shop = await addShop(api);
  });

  afterAll(async () => {
    await api.close();
  });

  const list = async (query: string, locale = 'fr'): Promise<Page<ProductSummary>> => {
    const response = await api.http
      .get(`/api/v1/products?${query}`)
      .set('X-Locale', locale)
      .expect(200);
    return response.body as Page<ProductSummary>;
  };
  const slugsIn = async (query: string, locale?: string) =>
    (await list(query, locale)).items.map(({ slug }) => slug);

  describe('its categories', () => {
    it('come in order, each in the best language there is', async () => {
      const top = await addCategory(staff, { fr: 'Maison', ar: 'المنزل' });
      const inner = await addCategory(staff, { en: 'Lamps' }, top.id);

      const read = async (locale: string) => {
        const response = await api.http
          .get('/api/v1/categories')
          .set('X-Locale', locale)
          .expect(200);
        const { items } = categoryTreeSchema.parse(response.body);
        return [top, inner].map(({ id }) => items.find((item) => item.id === id));
      };

      expect(await read('ar')).toMatchObject([
        { name: 'المنزل', parentId: null },
        { name: 'Lamps', parentId: top.id },
      ]);
      expect(await read('en')).toMatchObject([{ name: 'Maison' }, { name: 'Lamps' }]);
    });

    it('are put in another order, all of one level at once', async () => {
      const top = await addCategory(staff);
      const [a, b, c] = [
        await addCategory(staff, undefined, top.id),
        await addCategory(staff, undefined, top.id),
        await addCategory(staff, undefined, top.id),
      ] as const;
      const order = (ids: string[]) =>
        staff.post('/api/v1/categories/order').send({ parentId: top.id, ids });
      await order([c.id, a.id, b.id]).expect(204);

      const { items } = categoryTreeSchema.parse((await api.http.get('/api/v1/categories')).body);
      const inner = items.filter(({ parentId }) => parentId === top.id);
      expect(inner.map(({ id }) => id)).toEqual([c.id, a.id, b.id]);
      expect(codeOf(await order([a.id, b.id]).expect(409))).toBe('categories_differ');
      expect(codeOf(await order([a.id, b.id, top.id]).expect(409))).toBe('categories_differ');
    });

    it('have two levels and no more', async () => {
      const top = await addCategory(staff);
      const inner = await addCategory(staff, undefined, top.id);
      const names = [{ locale: 'fr', name: 'Trop loin' }];

      const third = await staff
        .post('/api/v1/categories')
        .send({ slug: newSlug('category'), parentId: inner.id, names })
        .expect(409);
      const intoItself = await staff
        .patch(`/api/v1/categories/${top.id}`)
        .set('If-Match', '"1"')
        .send({ parentId: top.id })
        .expect(409);
      const below = await staff
        .patch(`/api/v1/categories/${top.id}`)
        .set('If-Match', '"1"')
        .send({ parentId: (await addCategory(staff)).id })
        .expect(409);

      expect([third, intoItself, below].map(codeOf)).toEqual(Array(3).fill('invalid_parent'));
    });

    it('are not deleted while anything is in them', async () => {
      const top = await addCategory(staff);
      const inner = await addCategory(staff, undefined, top.id);
      const product = await addProduct(shop, inner);
      const remove = ({ id }: Shelf) =>
        staff.delete(`/api/v1/categories/${id}`).set('If-Match', '"1"');

      expect(codeOf(await remove(top).expect(409))).toBe('category_in_use');
      expect(codeOf(await remove(inner).expect(409))).toBe('category_in_use');
      await api.http.get(`/api/v1/products/by-slug/${product.slug}`).expect(200);

      const empty = await addCategory(staff);
      await remove(empty).expect(204);
      await staff.get(`/api/v1/categories/${empty.id}`).expect(404);
    });

    it('are changed only from the version that was read', async () => {
      const { id } = await addCategory(staff, { fr: 'Avant' });
      const change = (tag: string, name: string) =>
        staff
          .patch(`/api/v1/categories/${id}`)
          .set('If-Match', tag)
          .send({ names: [{ locale: 'fr', name }] });

      await change('"1"', 'Après').expect(200);
      const stale = await change('"1"', 'Trop tard').expect(412);

      expect(codeOf(stale)).toBe('precondition_failed');
      const { body } = (await staff.get(`/api/v1/categories/${id}`)) as { body: Category };
      expect(body).toMatchObject({ version: 2, names: [{ locale: 'fr', name: 'Après' }] });
    });

    it('take a slug once, and names in the languages of the store', async () => {
      const { slug } = await addCategory(staff);
      const create = (body: object) => staff.post('/api/v1/categories').send(body);

      const taken = await create({ slug, names: [{ locale: 'fr', name: 'X' }] }).expect(409);
      expect(codeOf(taken)).toBe('slug_taken');
      const foreign = await create({
        slug: newSlug('category'),
        names: [{ locale: 'de', name: 'X' }],
      }).expect(400);
      expect(problemSchema.parse(foreign.body).errors).toEqual([
        { path: 'names.0.locale', in: 'body', code: 'invalid_value' },
      ]);
    });
  });

  describe('its list of products', () => {
    let top: Shelf;
    let inner: Shelf;
    let other: Shop;
    let cheap: Product;
    let dear: Product;

    beforeAll(async () => {
      top = await addCategory(staff);
      inner = await addCategory(staff, undefined, top.id);
      other = await addShop(api);
      cheap = await addProduct(shop, top, { name: 'Bol', price: 100 });
      dear = await addProduct(other, inner, { name: 'Tapis', price: 9000, stock: 0 });
      await addProduct(shop, top, { name: 'Brouillon' }, false);
    });

    it('has what is on sale in a category and in those within it', async () => {
      const { items, total } = await list(`category=${top.slug}`);

      expect(items.map(({ slug }) => slug)).toEqual([dear.slug, cheap.slug]);
      expect(total).toBe(2);
      expect(items[0]).toMatchObject({
        price: { amount: 9000, currency: 'EUR' },
        inStock: false,
        image: null,
        seller: { slug: other.slug },
      });
      expect(await slugsIn(`category=${inner.slug}`)).toEqual([dear.slug]);
      expect(await slugsIn('category=no-such-category')).toEqual([]);
    });

    it('is narrowed by price, shop and what the store puts forward', async () => {
      const here = `category=${top.slug}`;
      expect(await slugsIn(`${here}&minPrice=101`)).toEqual([dear.slug]);
      expect(await slugsIn(`${here}&maxPrice=100`)).toEqual([cheap.slug]);
      expect(await slugsIn(`${here}&minPrice=101&maxPrice=8999`)).toEqual([]);
      expect(await slugsIn(`${here}&seller=${shop.slug}`)).toEqual([cheap.slug]);
      expect(await slugsIn(`${here}&featured=true`)).toEqual([]);

      cheap = (await edit(staff, cheap, { featured: true }).expect(200)).body as Product;

      expect(await slugsIn(`${here}&featured=true`)).toEqual([cheap.slug]);
      expect(await slugsIn(`${here}&featured=false`)).toEqual([dear.slug]);
    });

    it('is sorted, and cut into pages', async () => {
      const here = `category=${top.slug}`;
      expect(await slugsIn(`${here}&sort=price&order=asc`)).toEqual([cheap.slug, dear.slug]);
      expect(await slugsIn(`${here}&sort=name&order=asc`)).toEqual([cheap.slug, dear.slug]);
      expect(await slugsIn(`${here}&sort=created_at&order=asc`)).toEqual([cheap.slug, dear.slug]);
      const second = await list(`${here}&pageSize=1&page=2`);
      expect(second).toMatchObject({ total: 2, page: 2, items: [{ slug: cheap.slug }] });
    });

    it('leaves out the shops that are suspended', async () => {
      const gone = await addShop(api);
      const product = await addProduct(gone, inner);
      await runSql(
        api.database.url,
        `update sellers set status = 'suspended' where id = '${gone.id}'`,
      );

      expect(await slugsIn(`category=${inner.slug}`)).not.toContain(product.slug);
      await api.http.get(`/api/v1/products/by-slug/${product.slug}`).expect(404);
      await api.http.get(`/api/v1/products/${product.id}/related`).expect(404);
    });
  });

  describe('searching', () => {
    let lamp: Product;
    let teapot: Product;
    let here: string;

    beforeAll(async () => {
      const category = await addCategory(staff);
      here = `category=${category.slug}`;
      lamp = await addProduct(shop, category, {
        name: 'Lampe gravée',
        brand: 'Médina',
        description: 'Un abat-jour ajouré, pour la chambre',
        translations: [
          { locale: 'ar', name: 'مِصْبَاح نُحاسي', description: 'إضاءة دافئة للغرفة' },
          { locale: 'en', name: 'Engraved lamp', description: 'Warm light' },
        ],
      });
      teapot = await addProduct(shop, category, {
        name: 'براد شاي',
        sourceLocale: 'ar',
        description: 'من النحاس الأحمر، مثل المصابيح',
      });
      await addProduct(shop, category, { name: 'Tapis', description: 'De la laine' });
    });

    it.each([
      ['a word of the name', 'lampe'],
      ['a word without its accents', 'gravee'],
      ['capitals', 'LAMPE'],
      ['the beginning of a word', 'lam'],
      ['the brand', 'medina'],
      ['the description', 'chambre'],
      ['a translation', 'engraved'],
      ['a slip of the finger', 'lamppe'],
      ['Arabic without vowel signs', 'مصباح'],
      ['a part of an Arabic name', 'نحاسي'],
      ['an Arabic word of the description, in another spelling of alef', 'اضاءة'],
    ])('finds a product by %s', async (_what, q) => {
      expect(await slugsIn(`${here}&q=${encodeURIComponent(q)}`)).toContain(lamp.slug);
    });

    it('finds nothing where there is nothing, and takes no wildcards', async () => {
      for (const q of ['velo', '%', '_', "'; drop table products; --", '"unclosed']) {
        expect(await slugsIn(`${here}&q=${encodeURIComponent(q)}`), q).toEqual([]);
      }
    });

    it('puts the best fit first', async () => {
      const category = await addCategory(staff);
      const exact = await addProduct(shop, category, { name: 'Coussin', description: 'Doux' });
      const mentioned = await addProduct(shop, category, {
        name: 'Fauteuil',
        description: 'Avec son coussin',
      });

      expect(await slugsIn(`category=${category.slug}&q=coussin`)).toEqual([
        exact.slug,
        mentioned.slug,
      ]);
    });

    it('shows what it finds in the language that was asked for', async () => {
      const [found] = (await list(`${here}&q=lampe`, 'ar')).items;
      expect(found).toMatchObject({ name: 'مِصْبَاح نُحاسي', locale: 'ar' });
      const [own] = (await list(`${here}&q=${encodeURIComponent('براد')}`, 'en')).items;
      expect(own).toMatchObject({ slug: teapot.slug, name: 'براد شاي', locale: 'ar' });
    });

    it('begins to guess only when the words themselves find little', async () => {
      const category = await addCategory(staff);
      const meant = await addProduct(shop, category, { name: 'Vase bleu' });
      const near = await addProduct(shop, category, { name: 'Vases blancs' });
      const other = await addProduct(shop, category, { name: 'Envasement' });
      const q = `category=${category.slug}&q=vase`;

      expect(await slugsIn(`${q}&pageSize=2`)).toEqual([meant.slug, near.slug]);
      expect(await slugsIn(q)).toEqual([meant.slug, near.slug, other.slug]);
    });

    it('suggests products and departments while somebody types', async () => {
      const name = `Lanternes ${newSlug('no').slice(3)}`;
      const category = await addCategory(staff, { fr: name });
      const { slug } = await addProduct(shop, category, { name });
      const suggest = (q: string) =>
        api.http.get(`/api/v1/search/suggestions?q=${encodeURIComponent(q)}`);

      const response = await suggest(name.slice(0, -2)).set('X-Locale', 'fr').expect(200);
      expect(suggestionsSchema.parse(response.body)).toEqual({
        products: [{ slug, name, image: null }],
        categories: [{ slug: category.slug, name }],
      });
      await suggest('l').expect(400);
    });

    it('stops counting at a thousand, and still sorts by price among them all', async () => {
      const category = await addCategory(staff);
      const model = await addProduct(shop, category, { name: 'Bougie', price: 500 });
      await runSql(
        api.database.url,
        `insert into products (seller_id, category_id, slug, name, description, source_locale,
           price_minor, currency, status)
         select seller_id, category_id, slug || '-' || n, name, '', source_locale, 2000 - n,
           currency, status
         from products, generate_series(1, 1999) n where id = '${model.id}'`,
      );

      const found = await list(`category=${category.slug}&q=bougie&sort=price&order=asc`);
      expect(found).toMatchObject({ total: 1000, isTotalCapped: true });
      expect(found.items[0]?.price.amount).toBe(1);
      const all = await list(`category=${category.slug}`);
      expect(all.total).toBe(2000);
      expect(all).not.toHaveProperty('isTotalCapped');
    });

    it('is served by the indexes', async () => {
      const [plan] = await runSql<{ 'QUERY PLAN': object[] }>(
        api.database.url,
        'set enable_seqscan = off',
        `explain (format json) select id from products
         where search_words @@ 'lampe:*'
            or search_name like '%lampe%'
            or 'lampe' <% search_name`,
      );
      const text = JSON.stringify(plan);
      expect(text).toContain('products_search_words');
      expect(text).toContain('products_search_name');
    });
  });

  describe('what is remembered', () => {
    it('is asked for once, for each language, and forgotten when anything changes', async () => {
      const category = await addCategory(staff, { fr: 'Verres', ar: 'أكواب' });
      const product = await addProduct(shop, category, { name: 'Verre' });
      const here = `category=${category.slug}`;
      const nameIn = async (locale: string) => {
        const response = await api.http.get('/api/v1/categories').set('X-Locale', locale);
        const { items } = categoryTreeSchema.parse(response.body);
        return items.find(({ slug }) => slug === category.slug)?.name;
      };
      expect(await nameIn('fr')).toBe('Verres');
      expect(await nameIn('ar')).toBe('أكواب');
      expect((await list(here)).items[0]?.price.amount).not.toBe(1);

      await runSql(
        api.database.url,
        `update products set price_minor = 1 where id = '${product.id}'`,
      );
      expect((await list(here)).items[0]?.price.amount).not.toBe(1);

      await edit(staff, product, { price: 2 }).expect(200);
      expect((await list(here)).items[0]?.price.amount).toBe(2);
    });
  });

  describe('the queries it takes', () => {
    const queriesOf = async (path: string) => {
      const spy = vi.spyOn(pg.Client.prototype, 'query');
      await api.http.get(`/api/v1/products${path}`).expect(200);
      // The job queue has connections of its own, and asks whenever it likes.
      const { length } = spy.mock.calls.filter(([query]) =>
        /"(?:products|product_images|categories)"/.test(JSON.stringify(query).replaceAll('\\', '')),
      );
      spy.mockRestore();
      return length;
    };

    it('are as many for a full page as for one product', async () => {
      const category = await addCategory(staff);
      const { slug } = await addProduct(shop, category);
      await addProduct(shop, category);
      await addProduct(shop, category);

      expect(await queriesOf(`?category=${category.slug}`)).toBe(2);
      expect(await queriesOf(`?category=${category.slug}`)).toBe(0);
      expect(await queriesOf(`?category=${category.slug}&pageSize=1`)).toBe(2);
      expect(await queriesOf(`/by-slug/${slug}`)).toBe(3);
    });
  });

  it('names every address for the site map, and no product that is not on sale', async () => {
    const category = await addCategory(staff);
    const [sold, withdrawn] = [await addProduct(shop, category), await addProduct(shop, category)];
    await staff.post(`/api/v1/products/${withdrawn.id}/unpublish`).expect(200);

    const read = async (page: number) => {
      const response = await api.http.get(`/api/v1/products/slugs?page=${page}`).expect(200);
      return response.body as Page<string>;
    };
    const { total, pageSize } = await read(1);
    const { items } = await read(Math.ceil(total / pageSize));
    expect(items).toContain(sold.slug);
    expect(items).not.toContain(withdrawn.slug);
  });

  describe('the page of a product', () => {
    it('has everything a shopper needs, in the best language there is', async () => {
      const top = await addCategory(staff, { fr: 'Maison', ar: 'المنزل' });
      const inner = await addCategory(staff, { fr: 'Lampes' }, top.id);
      const { slug } = await addProduct(shop, inner, {
        name: 'Brass lamp',
        description: 'By hand',
        sourceLocale: 'en',
        translations: [{ locale: 'fr', name: 'Lampe en laiton', description: 'Fait main' }],
      });
      const read = async (locale: string) => {
        const response = await api.http
          .get(`/api/v1/products/by-slug/${slug}`)
          .set('X-Locale', locale)
          .expect(200);
        return productDetailSchema.parse(response.body);
      };

      expect(await read('en')).toMatchObject({ name: 'Brass lamp', locale: 'en' });
      expect(await read('fr')).toMatchObject({ name: 'Lampe en laiton', description: 'Fait main' });
      expect(await read('ar')).toMatchObject({
        name: 'Lampe en laiton',
        locale: 'fr',
        stock: 3,
        categories: [
          { slug: top.slug, name: 'المنزل' },
          { slug: inner.slug, name: 'Lampes' },
        ],
      });
    });

    it('is confirmed with 304 as long as nothing changed', async () => {
      const product = await addProduct(shop, await addCategory(staff));
      const path = `/api/v1/products/by-slug/${product.slug}`;
      const first = await api.http.get(path).set('X-Locale', 'fr').expect(200);
      const { etag, vary } = first.headers as Record<string, string>;
      expect(vary).toContain('X-Locale');
      const again = () =>
        api.http
          .get(path)
          .set('X-Locale', 'fr')
          .set('If-None-Match', etag ?? '');

      await again().expect(304);
      await edit(shop.browser, product, { price: 1 }).expect(200);
      await again().expect(200);
    });

    it('is not there while the product is not on sale', async () => {
      const draft = await addProduct(shop, await addCategory(staff), {}, false);

      await api.http.get(`/api/v1/products/by-slug/${draft.slug}`).expect(404);
    });

    it('names others like it, the nearest first', async () => {
      const top = await addCategory(staff);
      const [near, beside, far] = [
        await addCategory(staff, undefined, top.id),
        await addCategory(staff, undefined, top.id),
        await addCategory(staff),
      ];
      const origin = await addProduct(shop, near);
      const same = await addProduct(shop, near);
      const sibling = await addProduct(shop, beside);
      await addProduct(shop, far);

      const response = await api.http.get(`/api/v1/products/${origin.id}/related`).expect(200);

      expect((response.body as RelatedProducts).items.map(({ slug }) => slug)).toEqual([
        same.slug,
        sibling.slug,
      ]);
    });
  });

  describe('working on a product', () => {
    it('begins with finding what runs out', async () => {
      const own = await addShop(api);
      const category = await addCategory(staff);
      const few = await addProduct(own, category, { stock: 2 });
      await addProduct(own, category, { stock: 3 });
      const response = await own.browser.get('/api/v1/products/managed?maxStock=2').expect(200);
      expect((response.body as { items: { id: string }[] }).items.map(({ id }) => id)).toEqual([
        few.id,
      ]);
    });

    it('begins with a draft whose slug comes from its name', async () => {
      const category = await addCategory(staff);
      const name = 'Théière gravée, œuvre n° 7';
      const slug = 'theiere-gravee-oeuvre-n-7';

      const first = await addProduct(shop, category, { name }, false);
      const second = await addProduct(shop, category, { name }, false);
      const arabic = await addProduct(shop, category, { name: 'براد' }, false);

      expect(first).toMatchObject({ status: 'draft', slug, version: 1 });
      expect(second.slug).toMatch(/^theiere-gravee-oeuvre-n-7-[0-9a-f]{6}$/);
      expect(arabic.slug).toMatch(/^product-[0-9a-f]{6}$/);
      const taken = await shop.browser
        .post('/api/v1/products')
        .send({ categoryId: category.id, name, slug, sourceLocale: 'fr', price: 1 })
        .expect(409);
      expect(codeOf(taken)).toBe('slug_taken');
    });

    it('is refused on a version that is no longer the latest, and changes nothing', async () => {
      const product = await addProduct(shop, await addCategory(staff));
      const read = await shop.browser.get(`/api/v1/products/${product.id}`).expect(200);
      expect((read.headers as Record<string, string>)['etag']).toBe(`"${product.version}"`);

      await edit(shop.browser, product, { price: 1000 }).expect(200);
      const stale = await edit(staff, product, { price: 2000, translations: [] }).expect(412);

      expect(codeOf(stale)).toBe('precondition_failed');
      const after = (await shop.browser.get(`/api/v1/products/${product.id}`)).body as Product;
      expect(after).toMatchObject({ price: { amount: 1000 }, version: product.version + 1 });
      await shop.browser.patch(`/api/v1/products/${product.id}`).send({ price: 1 }).expect(428);
    });

    it('follows the table of states', async () => {
      const product = await addProduct(shop, await addCategory(staff), {}, false);
      const act = async (action: string) => {
        const response = await shop.browser.post(`/api/v1/products/${product.id}/${action}`);
        return response.status === 200 ? (response.body as Product).status : codeOf(response);
      };

      expect(await act('unpublish')).toBe('invalid_transition');
      expect(await act('publish')).toBe('active');
      expect(await act('publish')).toBe('invalid_transition');
      expect(await act('unpublish')).toBe('draft');
      expect(await act('archive')).toBe('archived');
      expect(await act('publish')).toBe('invalid_transition');
      expect(await act('restore')).toBe('draft');
    });

    it('moves once when two people press at the same moment', async () => {
      const product = await addProduct(shop, await addCategory(staff), {}, false);

      const answers = await Promise.all(
        [shop.browser, staff].map((who) => who.post(`/api/v1/products/${product.id}/publish`)),
      );

      expect(answers.map(({ status }) => status).sort((a, b) => a - b)).toEqual([200, 409]);
    });

    it('is for a seller only on their own products', async () => {
      const product = await addProduct(shop, await addCategory(staff));
      const { browser } = await addShop(api);
      const path = `/api/v1/products/${product.id}`;

      const answers = [
        await browser.get(path),
        await edit(browser, product, { price: 1 }),
        await browser.post(`${path}/archive`),
        await browser.post(`${path}/images`).attach('file', await picture(20, 20), 'a.png'),
        await browser.post(`${path}/order-images`).send({ imageIds: [] }),
        await browser.delete(`${path}/images/${product.id}`),
      ];

      expect(answers.map(({ status }) => status)).toEqual(answers.map(() => 404));
      const mine = await browser.get('/api/v1/products/managed').expect(200);
      expect(mine.body).toMatchObject({ total: 0 });
      const theirs = await shop.browser.get('/api/v1/products/managed?pageSize=100').expect(200);
      expect((theirs.body as Page<ManagedProduct>).items.map(({ id }) => id)).toContain(product.id);
      const after = (await shop.browser.get(path)).body as Product;
      expect(after).toMatchObject({ version: product.version, status: 'active', images: [] });
    });

    it('does not let a seller sell for another, or put themselves forward', async () => {
      const category = await addCategory(staff);
      const other = await addShop(api);
      const body = { categoryId: category.id, name: 'X', sourceLocale: 'fr', price: 1 };

      const forOther = await shop.browser
        .post('/api/v1/products')
        .send({ ...body, sellerId: other.id })
        .expect(409);
      expect(codeOf(forOther)).toBe('unknown_seller');
      const byStaff = await staff
        .post('/api/v1/products')
        .send({ ...body, sellerId: other.id })
        .expect(201);
      expect(byStaff.body).toMatchObject({ sellerId: other.id });
      const own = await addProduct(shop, category);
      await edit(shop.browser, own, { featured: true }).expect(403);
      const shopless = await signedIn(api, await addPerson(api, 'seller'));
      expect(codeOf(await shopless.post('/api/v1/products').send(body).expect(409))).toBe(
        'no_shop',
      );
    });

    it('takes each language once, and the original is not one of the translations', async () => {
      const product = await addProduct(shop, await addCategory(staff));
      const inFrench = { locale: 'fr', name: 'X', description: '' };
      const inArabic = { locale: 'ar', name: 'X', description: '' };

      await edit(shop.browser, product, { translations: [inFrench] }).expect(400);
      await edit(shop.browser, product, { translations: [inArabic, inArabic] }).expect(400);
      const done = await edit(shop.browser, product, { translations: [inArabic] }).expect(200);
      const changed = done.body as Product;
      await edit(shop.browser, changed, { sourceLocale: 'ar' }).expect(400);
      await edit(shop.browser, changed, { sourceLocale: 'de' }).expect(400);
    });

    it('needs a category that exists', async () => {
      const product = await addProduct(shop, await addCategory(staff));

      const response = await edit(shop.browser, product, { categoryId: product.id }).expect(409);

      expect(codeOf(response)).toBe('unknown_category');
    });
  });

  describe('the images of a product', () => {
    const upload = (product: Product, bytes: Buffer, name = 'picture.png') =>
      shop.browser.post(`/api/v1/products/${product.id}/images`).attach('file', bytes, name);

    it('are added, put in order and removed with their files', async () => {
      const product = await addProduct(shop, await addCategory(staff));
      const added: ProductImage[] = [];
      for (const width of [200, 210, 220]) {
        const response = await upload(product, await picture(width, 100)).expect(201);
        added.push(response.body as ProductImage);
      }
      const [first, second, third] = added.map(({ id }) => id);
      expect(added[0]).toMatchObject({ width: 200, variants: [{ width: 160 }, { width: 200 }] });

      const order = (imageIds: (string | undefined)[]) =>
        shop.browser.post(`/api/v1/products/${product.id}/order-images`).send({ imageIds });
      const ordered = await order([third, first, second]).expect(200);
      expect((ordered.body as Product).images.map(({ id }) => id)).toEqual([third, first, second]);
      for (const wrong of [
        [third, first],
        [third, first, first],
        [third, first, product.id],
      ]) {
        expect(codeOf(await order(wrong).expect(409))).toBe('images_differ');
      }

      const url = added[2]?.variants[0]?.url ?? '';
      await api.http.get(url).expect(200);
      await shop.browser
        .delete(`/api/v1/products/${product.id}/images/${String(third)}`)
        .expect(204);
      const page = await api.http.get(`/api/v1/products/by-slug/${product.slug}`).expect(200);
      expect(productDetailSchema.parse(page.body).images.map(({ id }) => id)).toEqual([
        first,
        second,
      ]);
      await expect.poll(async () => (await api.http.get(url)).status).toBe(404);
      const [card] = (await list(`seller=${shop.slug}&q=laiton&pageSize=100`)).items.filter(
        ({ id }) => id === product.id,
      );
      expect(card?.image?.id).toBe(first);
    });

    it('stand for the categories the product is in, and for no other', async () => {
      const parent = await addCategory(staff);
      const child = await addCategory(staff, undefined, parent.id);
      const beside = await addCategory(staff, undefined, parent.id);
      const elsewhere = await addCategory(staff);
      const pictureIn = async (category: Shelf): Promise<string> => {
        const added = await upload(await addProduct(shop, category), await picture(30, 30));
        return (added.body as ProductImage).id;
      };
      const [inside, outside] = [await pictureIn(child), await pictureIn(elsewhere)];

      const tree = categoryTreeSchema.parse((await api.http.get('/api/v1/categories')).body);
      const pictureOf = ({ id }: { id: string }) =>
        tree.items.find((category) => category.id === id)?.image?.id;
      expect([pictureOf(parent), pictureOf(child)]).toEqual([inside, inside]);
      expect(pictureOf(elsewhere)).toBe(outside);
      expect(pictureOf(beside)).toBeUndefined();
    });

    it('are refused when they are no image, too large, or not a form', async () => {
      const product = await addProduct(shop, await addCategory(staff));
      const path = `/api/v1/products/${product.id}/images`;

      expect(codeOf(await upload(product, Buffer.from('<svg></svg>')).expect(415))).toBe(
        'unsupported_media_type',
      );
      expect(codeOf(await upload(product, Buffer.alloc(MAX_IMAGE_BYTES + 1)).expect(413))).toBe(
        'payload_too_large',
      );
      await shop.browser.post(path).send({ file: 'x' }).expect(415);
      await shop.browser
        .post(path)
        .attach('other', await picture(9, 9), 'a.png')
        .expect(400);
      const missing = await shop.browser.post(path).expect(400);
      expect(problemSchema.parse(missing.body).errors).toEqual([
        { path: 'file', in: 'body', code: 'required' },
      ]);
      await shop.browser
        .post('/api/v1/products')
        .attach('file', await picture(9, 9), 'a.png')
        .expect(415);
      expect(
        await runSql(
          api.database.url,
          'select 1 from media m left join product_images i on i.media_id = m.id where i.id is null',
        ),
      ).toEqual([]);
    });

    it('are eight at most, also when they arrive together', async () => {
      const product = await addProduct(shop, await addCategory(staff));
      const bytes = await picture(30, 30);

      const answers = await Promise.all(Array.from({ length: 10 }, () => upload(product, bytes)));

      expect(answers.filter(({ status }) => status === 201)).toHaveLength(8);
      const refused = answers.filter(({ status }) => status === 409);
      expect(refused.map(codeOf)).toEqual(['too_many_images', 'too_many_images']);
      const [left] = await runSql<{ loose: number }>(
        api.database.url,
        'select count(*)::int as loose from media m left join product_images i on i.media_id = m.id where i.id is null',
      );
      expect(left?.loose).toBe(0);
    });
  });
});

describe('selling in a store with mail', () => {
  it('begins once the address of the seller is confirmed', async () => {
    const api = await startTestApp({ env: { TRUST_PROXY: '1', ...mailOn() } });
    try {
      const staff = await signedIn(api, await addPerson(api, 'admin'));
      const category = await addCategory(staff);
      const { browser, person } = await addShop(api);
      const create = () =>
        browser
          .post('/api/v1/products')
          .send({ categoryId: category.id, name: 'X', sourceLocale: 'fr', price: 1 });

      expect(codeOf(await create().expect(403))).toBe('email_not_verified');
      await runSql(
        api.database.url,
        `update users set email_verified_at = now() where id = '${person.id}'`,
      );
      await create().expect(201);
    } finally {
      await api.close();
    }
  });
});

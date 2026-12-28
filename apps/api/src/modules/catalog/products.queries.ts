import {
  isStaff,
  type ListManagedProductsQuery,
  type ListProductsQuery,
  type PageQuery,
  type ProductStatus,
} from '@el-marchi/contracts';
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  getColumns,
  gt,
  gte,
  inArray,
  lte,
  max,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { alias, union, type PgColumn } from 'drizzle-orm/pg-core';
import type { CurrentUser } from '../../platform/auth/current-user.js';
import type { Changes, Database } from '../../platform/db/database.js';
import { containing, pageWindow, sortOrder } from '../../platform/db/listing.js';
import { media } from '../../platform/storage/media.schema.js';
import {
  categories,
  products,
  productImages,
  productTranslations,
  searchText,
  sellers,
} from './catalog.schema.js';
import { categoriesWithin, type Languages, type PictureRow } from './categories.queries.js';

const { searchName: _name, searchWords: _words, ...stored } = getColumns(products);

export type ProductRow = Omit<typeof products.$inferSelect, 'searchName' | 'searchWords'>;
export type ProductTranslation = Pick<
  typeof productTranslations.$inferSelect,
  'locale' | 'name' | 'description'
>;

const shop = { slug: sellers.slug, name: sellers.name };

export const isOnSale = and(eq(products.status, 'active'), eq(sellers.status, 'active'));

const isInStock = (wanted: boolean): SQL =>
  wanted ? gt(products.stock, 0) : eq(products.stock, 0);

const inRequested = alias(productTranslations, 'in_requested');
const inFallback = alias(productTranslations, 'in_fallback');

const text = {
  name: sql<string>`coalesce(${inRequested.name}, ${inFallback.name}, ${products.name})`,
  description: sql<string>`coalesce(${inRequested.description}, ${inFallback.description}, ${products.description})`,
  locale: sql<string>`coalesce(${inRequested.locale}, ${inFallback.locale}, ${products.sourceLocale})`,
};

const summary = {
  id: products.id,
  slug: products.slug,
  name: text.name,
  locale: text.locale,
  brand: products.brand,
  priceMinor: products.priceMinor,
  currency: products.currency,
  stock: products.stock,
  seller: shop,
};

const translated = ({ requested, fallback }: Languages) => ({
  requested: and(
    eq(inRequested.productId, products.id),
    eq(inRequested.locale, requested),
    ne(products.sourceLocale, requested),
  ),
  fallback: and(
    eq(inFallback.productId, products.id),
    eq(inFallback.locale, fallback),
    // The product's own text comes before a translation when it is in the language asked for.
    ne(products.sourceLocale, requested),
    ne(products.sourceLocale, fallback),
  ),
});

/** What a picture needs to be shown, with its own id and not that of its file. */
const picture = {
  id: productImages.id,
  key: media.key,
  width: media.width,
  height: media.height,
  variants: media.variants,
  hasAvif: media.hasAvif,
};

const firstPicture = (tx: Database) =>
  tx
    .select(picture)
    .from(productImages)
    .innerJoin(media, eq(media.id, productImages.mediaId))
    .where(eq(productImages.productId, products.id))
    .orderBy(asc(productImages.position), asc(productImages.id))
    .limit(1)
    .as('first_picture');

const pictureOf = ({
  id,
  key,
  width,
  height,
  variants,
  hasAvif,
}: ReturnType<typeof firstPicture>) => ({ id, key, width, height, variants, hasAvif });

const selectSummaries = (tx: Database, languages: Languages) => {
  const on = translated(languages);
  const first = firstPicture(tx);
  return tx
    .select({ ...summary, picture: pictureOf(first) })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(inRequested, on.requested)
    .leftJoin(inFallback, on.fallback)
    .leftJoinLateral(first, sql`true`);
};

export type SummaryRow = Awaited<ReturnType<typeof selectSummaries>>[number];

/** Nobody looks through more, and finding and ranking them all is what makes a search slow. */
const MOST_FOUND = 1000;
/** Fewer letters are inside of nearly every word. */
const LETTERS_FOR_PARTS = 3;

interface Searchable {
  readonly searchName: PgColumn;
  readonly searchWords: PgColumn;
}

type Matches = (texts: Searchable) => SQL | undefined;

/** Every word, and what may be the beginning of the last one. */
function wordsOf(q: string): SQL {
  const words = sql`websearch_to_tsquery('simple', ${searchText(q)})::text`;
  return sql`(nullif(${words}, '') || ':*')::tsquery`;
}

const byWords =
  (q: string): Matches =>
  ({ searchWords }) =>
    sql`${searchWords} @@ ${wordsOf(q)}`;

/** Inside of words, as Arabic writes the article onto them, and with a slip of the finger. */
const byLetters =
  (q: string): Matches =>
  ({ searchName }) =>
    or(
      sql`${searchName} like ${searchText(containing(q))}`,
      sql`${searchText(q)} <% ${searchName}`,
    );

async function selectMatching(
  tx: Database,
  matches: Matches,
  wanted: SQL | undefined,
): Promise<string[]> {
  const limit = MOST_FOUND + 1;
  const own = tx
    .select({ id: products.id })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .where(and(wanted, matches(products)))
    .limit(limit);
  const translations = tx
    .select({ id: products.id })
    .from(productTranslations)
    .innerJoin(products, eq(products.id, productTranslations.productId))
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .where(and(wanted, matches(productTranslations)))
    .limit(limit);
  const found = await union(own, translations).limit(limit);
  return found.map(({ id }) => id);
}

interface Found {
  /** Of the products `wanted` lets through, those that fit the text. */
  readonly where: SQL | undefined;
  readonly total: number;
  readonly isTotalCapped: boolean;
}

/** By words first. By letters, which is slower and finds more than was meant, only if need be. */
async function find(
  tx: Database,
  q: string,
  wanted: SQL | undefined,
  query: PageQuery & { readonly sort: string },
): Promise<Found> {
  let ids = await selectMatching(tx, byWords(q), wanted);
  if (ids.length < query.pageSize && q.length >= LETTERS_FOR_PARTS) {
    ids = [...new Set([...ids, ...(await selectMatching(tx, byLetters(q), wanted))])];
  }
  const isTotalCapped = ids.length > MOST_FOUND;
  const total = Math.min(ids.length, MOST_FOUND);
  if (!isTotalCapped || query.sort === 'relevance') {
    return { where: inArray(products.id, ids.slice(0, MOST_FOUND)), total, isTotalCapped };
  }
  // The cheapest of them all may not be among those found so far, so each row is asked.
  const matches = byWords(q);
  const inTranslation = tx
    .select({ id: productTranslations.productId })
    .from(productTranslations)
    .where(and(eq(productTranslations.productId, products.id), matches(productTranslations)));
  return { where: and(wanted, or(matches(products), exists(inTranslation))), total, isTotalCapped };
}

async function countWhere(tx: Database, where: SQL | undefined): Promise<number> {
  const [counted] = await tx
    .select({ total: count() })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .where(where);
  return counted?.total ?? 0;
}

function relevance(q: string): SQL {
  const wanted = searchText(q);
  return sql`greatest(
    word_similarity(${wanted}, ${products.searchName}),
    (select max(word_similarity(${wanted}, t.search_name))
     from ${productTranslations} t where t.product_id = ${products.id})
  ) + ts_rank(${products.searchWords}, ${wordsOf(q)})`;
}

export interface StockChange {
  readonly productId: string;
  readonly change: number;
}

export interface RowPage<Row> {
  readonly rows: Row[];
  readonly total: number;
  readonly isTotalCapped?: boolean;
}

export async function selectProductPage(
  tx: Database,
  query: ListProductsQuery,
  languages: Languages,
): Promise<RowPage<SummaryRow>> {
  const { q, category, seller, minPrice, maxPrice, featured, inStock } = query;
  const wanted = and(
    isOnSale,
    category === undefined
      ? undefined
      : inArray(products.categoryId, categoriesWithin(tx, category)),
    seller === undefined ? undefined : eq(sellers.slug, seller),
    minPrice === undefined ? undefined : gte(products.priceMinor, minPrice),
    maxPrice === undefined ? undefined : lte(products.priceMinor, maxPrice),
    featured === undefined ? undefined : eq(products.featured, featured),
    inStock === undefined ? undefined : isInStock(inStock),
  );
  const found = q === undefined ? undefined : await find(tx, q, wanted, query);
  const { limit, offset } = pageWindow(query);
  const order = sortOrder(
    query,
    {
      relevance: q === undefined ? products.createdAt : relevance(q),
      created_at: products.createdAt,
      price: products.priceMinor,
      name: text.name,
    },
    products.id,
  );
  const on = translated(languages);
  // First which ones, from the index alone; only those are then joined with their pictures.
  const page = tx
    .select({ id: products.id })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(inRequested, on.requested)
    .leftJoin(inFallback, on.fallback)
    .where(found ? found.where : wanted)
    .orderBy(...order)
    .limit(limit)
    .offset(offset);
  const [rows, total] = await Promise.all([
    selectSummaries(tx, languages)
      .where(inArray(products.id, page))
      .orderBy(...order),
    found?.total ?? countWhere(tx, wanted),
  ]);
  return { rows, total, ...(found?.isTotalCapped && { isTotalCapped: true }) };
}

/** For the site map: the addresses alone, in an order that new products do not disturb. */
export async function selectSlugPage(tx: Database, query: PageQuery): Promise<RowPage<string>> {
  const { limit, offset } = pageWindow(query);
  const [rows, total] = await Promise.all([
    tx
      .select({ slug: products.slug })
      .from(products)
      .innerJoin(sellers, eq(sellers.id, products.sellerId))
      .where(isOnSale)
      .orderBy(asc(products.id))
      .limit(limit)
      .offset(offset),
    countWhere(tx, isOnSale),
  ]);
  return { rows: rows.map(({ slug }) => slug), total };
}

/** Also those that are no longer sold: a cart says so. */
export async function selectOffers(tx: Database, ids: readonly string[], languages: Languages) {
  const on = translated(languages);
  const first = firstPicture(tx);
  return tx
    .select({
      ...summary,
      picture: pictureOf(first),
      sellerId: products.sellerId,
      isOnSale: sql<boolean>`${products.status} = 'active' and ${sellers.status} = 'active'`,
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(inRequested, on.requested)
    .leftJoin(inFallback, on.fallback)
    .leftJoinLateral(first, sql`true`)
    .where(inArray(products.id, [...ids]));
}

/** In one order for everybody, so that two orders of the same products never wait for each other. */
export async function holdProducts(tx: Database, ids: readonly string[]): Promise<void> {
  await tx
    .select({ id: products.id })
    .from(products)
    .where(inArray(products.id, [...ids]))
    .orderBy(asc(products.id))
    .for('update');
}

/** Raises the version too: an editor that was open would put back the number it had read. */
export async function changeStock(tx: Database, changes: readonly StockChange[]): Promise<void> {
  const ids = sql.param(changes.map(({ productId }) => productId));
  const by = sql.param(changes.map(({ change }) => change));
  // eslint-disable-next-line drizzle/enforce-update-with-where -- the rule does not see the `where` behind the `from`
  await tx
    .update(products)
    .set({ stock: sql`${products.stock} + moved.change`, version: sql`${products.version} + 1` })
    .from(sql`unnest(${ids}::uuid[], ${by}::integer[]) as moved (id, change)`)
    .where(sql`${products.id} = moved.id`);
}

export async function findOnSaleBySlug(tx: Database, slug: string, languages: Languages) {
  const on = translated(languages);
  const [row] = await tx
    .select({ ...summary, description: text.description, categoryId: products.categoryId })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(inRequested, on.requested)
    .leftJoin(inFallback, on.fallback)
    .where(and(eq(products.slug, slug), isOnSale));
  return row;
}

export async function selectRelated(
  tx: Database,
  id: string,
  limit: number,
  languages: Languages,
): Promise<SummaryRow[] | undefined> {
  const [origin] = await tx
    .select({ categoryId: products.categoryId, parentId: categories.parentId })
    .from(products)
    .innerJoin(categories, eq(categories.id, products.categoryId))
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .where(and(eq(products.id, id), isOnSale));
  if (!origin) return undefined;
  const { categoryId, parentId } = origin;
  const newestIn = (category: SQL | undefined, count: number) =>
    selectSummaries(tx, languages)
      .where(and(isOnSale, ne(products.id, id), category))
      .orderBy(desc(products.createdAt), desc(products.id))
      .limit(count);
  const nearest = await newestIn(eq(products.categoryId, categoryId), limit);
  if (nearest.length === limit || parentId === null) return nearest;
  const beside = tx
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.parentId, parentId), ne(categories.id, categoryId)));
  const others = await newestIn(inArray(products.categoryId, beside), limit - nearest.length);
  return [...nearest, ...others];
}

const within = (tx: Database, worker: CurrentUser): SQL | undefined =>
  isStaff(worker.roles)
    ? undefined
    : inArray(
        products.sellerId,
        tx.select({ id: sellers.id }).from(sellers).where(eq(sellers.ownerId, worker.id)),
      );

export async function selectManagedPage(
  tx: Database,
  query: ListManagedProductsQuery,
  worker: CurrentUser,
) {
  const wanted = and(
    within(tx, worker),
    query.status === undefined ? undefined : eq(products.status, query.status),
    query.maxStock === undefined ? undefined : lte(products.stock, query.maxStock),
  );
  const found = query.q === undefined ? undefined : await find(tx, query.q, wanted, query);
  const { limit, offset } = pageWindow(query);
  const columns = {
    updated_at: products.updatedAt,
    name: products.name,
    price: products.priceMinor,
    stock: products.stock,
  };
  const first = firstPicture(tx);
  const [rows, total] = await Promise.all([
    tx
      .select({
        id: products.id,
        slug: products.slug,
        status: products.status,
        name: products.name,
        priceMinor: products.priceMinor,
        currency: products.currency,
        stock: products.stock,
        featured: products.featured,
        updatedAt: products.updatedAt,
        seller: shop,
        picture: pictureOf(first),
      })
      .from(products)
      .innerJoin(sellers, eq(sellers.id, products.sellerId))
      .leftJoinLateral(first, sql`true`)
      .where(found ? found.where : wanted)
      .orderBy(...sortOrder(query, columns, products.id))
      .limit(limit)
      .offset(offset),
    found?.total ?? countWhere(tx, wanted),
  ]);
  return { rows, total, ...(found?.isTotalCapped && { isTotalCapped: true }) };
}

/** Whether the product is this worker's to change, and what decides if it may be. */
export async function checkManaged(
  tx: Database,
  id: string,
  worker: CurrentUser,
  { hold = false } = {},
): Promise<Pick<ProductRow, 'status' | 'sourceLocale'> | undefined> {
  const query = tx
    .select({ status: products.status, sourceLocale: products.sourceLocale })
    .from(products)
    .where(and(eq(products.id, id), within(tx, worker)));
  const [row] = await (hold ? query.for('update') : query);
  return row;
}

export async function findManaged(
  tx: Database,
  id: string,
  worker: CurrentUser,
): Promise<ProductRow | undefined> {
  const [row] = await tx
    .select(stored)
    .from(products)
    .where(and(eq(products.id, id), within(tx, worker)));
  return row;
}

export async function findShopOf(tx: Database, ownerId: string): Promise<string | undefined> {
  const [row] = await tx
    .select({ id: sellers.id })
    .from(sellers)
    .where(eq(sellers.ownerId, ownerId));
  return row?.id;
}

export async function insertProduct(
  tx: Database,
  product: typeof products.$inferInsert,
): Promise<ProductRow | undefined> {
  const [created] = await tx
    .insert(products)
    .values(product)
    .onConflictDoNothing({ target: products.slug })
    .returning(stored);
  return created;
}

export async function updateProductAt(
  tx: Database,
  id: string,
  version: number,
  change: Changes<typeof products.$inferInsert>,
): Promise<ProductRow | undefined> {
  const [changed] = await tx
    .update(products)
    .set({ ...change, version: version + 1, updatedAt: new Date() })
    .where(and(eq(products.id, id), eq(products.version, version)))
    .returning(stored);
  return changed;
}

export async function moveProduct(
  tx: Database,
  id: string,
  from: ProductStatus,
  to: ProductStatus,
): Promise<ProductRow | undefined> {
  const [moved] = await tx
    .update(products)
    .set({ status: to, version: sql`${products.version} + 1`, updatedAt: new Date() })
    .where(and(eq(products.id, id), eq(products.status, from)))
    .returning(stored);
  return moved;
}

export async function selectTranslations(tx: Database, id: string): Promise<ProductTranslation[]> {
  return tx
    .select({
      locale: productTranslations.locale,
      name: productTranslations.name,
      description: productTranslations.description,
    })
    .from(productTranslations)
    .where(eq(productTranslations.productId, id))
    .orderBy(asc(productTranslations.locale));
}

export async function replaceTranslations(
  tx: Database,
  productId: string,
  translations: readonly ProductTranslation[],
): Promise<void> {
  await tx.delete(productTranslations).where(eq(productTranslations.productId, productId));
  if (translations.length === 0) return;
  await tx
    .insert(productTranslations)
    .values(translations.map((translation) => ({ productId, ...translation })));
}

export async function selectPicturesOf(tx: Database, productId: string): Promise<PictureRow[]> {
  return tx
    .select(picture)
    .from(productImages)
    .innerJoin(media, eq(media.id, productImages.mediaId))
    .where(eq(productImages.productId, productId))
    .orderBy(asc(productImages.position), asc(productImages.id));
}

export async function appendImage(
  tx: Database,
  productId: string,
  mediaId: string,
): Promise<string> {
  const [last] = await tx
    .select({ position: max(productImages.position) })
    .from(productImages)
    .where(eq(productImages.productId, productId));
  const [created] = await tx
    .insert(productImages)
    .values({ productId, mediaId, position: (last?.position ?? -1) + 1 })
    .returning({ id: productImages.id });
  if (!created) throw new Error('The image was not stored');
  return created.id;
}

export async function deleteImage(
  tx: Database,
  productId: string,
  id: string,
): Promise<string | undefined> {
  const [deleted] = await tx
    .delete(productImages)
    .where(and(eq(productImages.id, id), eq(productImages.productId, productId)))
    .returning({ mediaId: productImages.mediaId });
  return deleted?.mediaId;
}

export async function orderImages(tx: Database, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  const places = sql.join(
    ids.map((id, position) => sql`(${id}::uuid, ${position}::int)`),
    sql`, `,
  );
  await tx.execute(sql`
    update ${productImages} set position = wanted.position
    from (values ${places}) as wanted (id, position)
    where ${productImages.id} = wanted.id
  `);
}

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
import { only, type Fields } from '../../platform/db/columns.js';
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
import { categoriesWithin, type Languages } from './categories.queries.js';

const columns = getColumns(products);

export const STORED = [
  'id',
  'slug',
  'status',
  'categoryId',
  'name',
  'description',
  'sourceLocale',
  'brand',
  'priceMinor',
  'currency',
  'stock',
  'featured',
  'version',
] as const;

export type ProductRow = Pick<typeof products.$inferSelect, (typeof STORED)[number]>;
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
  priceMinor: products.priceMinor,
  currency: products.currency,
  stock: products.stock,
  seller: { name: sellers.name },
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
    ne(products.sourceLocale, requested),
    ne(products.sourceLocale, fallback),
  ),
});

const picture = {
  id: productImages.id,
  key: media.key,
  widths: media.widths,
  hasAvif: media.hasAvif,
};

const firstPicture = (tx: Database) =>
  tx
    .select(only(picture, ['key', 'widths', 'hasAvif']))
    .from(productImages)
    .innerJoin(media, eq(media.id, productImages.mediaId))
    .where(eq(productImages.productId, products.id))
    .orderBy(asc(productImages.position), asc(productImages.id))
    .limit(1)
    .as('first_picture');

const pictureOf = ({ key, widths, hasAvif }: ReturnType<typeof firstPicture>) => ({
  key,
  widths,
  hasAvif,
});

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

/** Ranking every match is what makes a search slow. */
const MOST_FOUND = 1000;
const LETTERS_FOR_PARTS = 3;

interface Searchable {
  readonly searchName: PgColumn;
  readonly searchWords: PgColumn;
}

type Matches = (texts: Searchable) => SQL | undefined;

function wordsOf(q: string): SQL {
  const words = sql`websearch_to_tsquery('simple', ${searchText(q)})::text`;
  return sql`(nullif(${words}, '') || ':*')::tsquery`;
}

const byWords =
  (q: string): Matches =>
  ({ searchWords }) =>
    sql`${searchWords} @@ ${wordsOf(q)}`;

/** Finds parts of words, for the Arabic article, and typing errors. */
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
  readonly where: SQL | undefined;
  readonly total: number;
  readonly isTotalCapped: boolean;
}

/** By letters is slower and finds too much, so only when words find too little. */
async function find(
  tx: Database,
  q: string,
  wanted: SQL | undefined,
  query: PageQuery & { readonly sort?: string },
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

interface RowPage<Row> {
  readonly rows: Row[];
  readonly total: number;
  readonly isTotalCapped?: boolean;
}

/** Ids from the index first; only those are joined with their pictures. */
async function findPage(tx: Database, query: ListProductsQuery, languages: Languages) {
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
  return { isOnPage: inArray(products.id, page), order, found, wanted };
}

export async function selectProductPage(
  tx: Database,
  query: ListProductsQuery,
  languages: Languages,
): Promise<RowPage<SummaryRow>> {
  const { isOnPage, order, found, wanted } = await findPage(tx, query, languages);
  const [rows, total] = await Promise.all([
    selectSummaries(tx, languages)
      .where(isOnPage)
      .orderBy(...order),
    found?.total ?? countWhere(tx, wanted),
  ]);
  return { rows, total, ...(found?.isTotalCapped && { isTotalCapped: true }) };
}

export async function selectSuggested(
  tx: Database,
  query: ListProductsQuery,
  languages: Languages,
) {
  const { isOnPage, order } = await findPage(tx, query, languages);
  const on = translated(languages);
  const first = firstPicture(tx);
  return tx
    .select({ slug: products.slug, name: text.name, picture: pictureOf(first) })
    .from(products)
    .leftJoin(inRequested, on.requested)
    .leftJoin(inFallback, on.fallback)
    .leftJoinLateral(first, sql`true`)
    .where(isOnPage)
    .orderBy(...order);
}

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

const shelf = {
  id: products.id,
  priceMinor: products.priceMinor,
  stock: products.stock,
  isOnSale: sql<boolean>`${isOnSale}`,
};

export type ShelfFields = Fields<typeof shelf>;

export async function selectShelf<Named extends ShelfFields>(
  tx: Database,
  ids: readonly string[],
  ...names: Named
) {
  return tx
    .select(only(shelf, names))
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .where(inArray(products.id, [...ids]));
}

const offer = {
  ...shelf,
  name: text.name,
  locale: text.locale,
  currency: products.currency,
  seller: shop,
  sellerId: products.sellerId,
  shopName: sellers.name,
};

export async function selectOffers<Named extends Fields<typeof offer>>(
  tx: Database,
  ids: readonly string[],
  languages: Languages,
  ...names: Named
) {
  const on = translated(languages);
  return tx
    .select(only(offer, names))
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(inRequested, on.requested)
    .leftJoin(inFallback, on.fallback)
    .where(inArray(products.id, [...ids]));
}

export async function selectCards(tx: Database, ids: readonly string[]) {
  const first = firstPicture(tx);
  return tx
    .select({ id: products.id, slug: products.slug, picture: pictureOf(first) })
    .from(products)
    .leftJoinLateral(first, sql`true`)
    .where(inArray(products.id, [...ids]));
}

/** Always in the same order, so that two orders cannot deadlock. */
export async function holdProducts(tx: Database, ids: readonly string[]): Promise<void> {
  await tx
    .select({ id: products.id })
    .from(products)
    .where(inArray(products.id, [...ids]))
    .orderBy(asc(products.id))
    .for('update');
}

/** Raises the version too, or an open editor would put the old stock back. */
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
    .select({
      ...summary,
      seller: shop,
      brand: products.brand,
      description: text.description,
      categoryId: products.categoryId,
    })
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
  const order =
    query.maxStock === undefined
      ? [desc(products.updatedAt), desc(products.id)]
      : [asc(products.stock), asc(products.id)];
  const first = firstPicture(tx);
  const [rows, total] = await Promise.all([
    tx
      .select({
        id: products.id,
        status: products.status,
        name: products.name,
        priceMinor: products.priceMinor,
        currency: products.currency,
        stock: products.stock,
        seller: { name: sellers.name },
        picture: pictureOf(first),
      })
      .from(products)
      .innerJoin(sellers, eq(sellers.id, products.sellerId))
      .leftJoinLateral(first, sql`true`)
      .where(found ? found.where : wanted)
      .orderBy(...order)
      .limit(limit)
      .offset(offset),
    found?.total ?? countWhere(tx, wanted),
  ]);
  return { rows, total, ...(found?.isTotalCapped && { isTotalCapped: true }) };
}

export async function findManaged<Named extends Fields<typeof columns>>(
  tx: Database,
  {
    id,
    worker,
    hold,
  }: { readonly id: string; readonly worker: CurrentUser; readonly hold?: boolean },
  ...names: Named
) {
  const query = tx
    .select(only(columns, names))
    .from(products)
    .where(and(eq(products.id, id), within(tx, worker)));
  const [row] = await (hold ? query.for('update') : query);
  return row;
}

export async function insertProduct(
  tx: Database,
  product: typeof products.$inferInsert,
): Promise<string | undefined> {
  const [created] = await tx
    .insert(products)
    .values(product)
    .onConflictDoNothing({ target: products.slug })
    .returning({ id: products.id });
  return created?.id;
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
    .returning(only(columns, STORED));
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
    .returning(only(columns, STORED));
  return moved;
}

const translation = only(getColumns(productTranslations), ['locale', 'name', 'description']);

export async function selectTranslations<Named extends Fields<typeof translation>>(
  tx: Database,
  id: string,
  ...names: Named
) {
  return tx
    .select(only(translation, names))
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

export const countPicturesOf = (tx: Database, productId: string) =>
  tx.$count(productImages, eq(productImages.productId, productId));

export async function selectPicturesOf<Named extends Fields<typeof picture>>(
  tx: Database,
  productId: string,
  ...names: Named
) {
  return tx
    .select(only(picture, names))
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

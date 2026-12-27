import {
  isStaff,
  type ListManagedProductsQuery,
  type ListProductsQuery,
  type ProductStatus,
} from '@el-marchi/contracts';
import { and, asc, count, eq, gte, inArray, lte, max, ne, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { CurrentUser } from '../../platform/auth/current-user.js';
import type { Changes, Database } from '../../platform/db/database.js';
import { pageWindow, sortOrder } from '../../platform/db/listing.js';
import {
  categories,
  products,
  productImages,
  productTranslations,
  searchText,
  searchVector,
  sellers,
} from './catalog.schema.js';
import { categoriesWithin, type Languages } from './categories.queries.js';

type ProductRow = typeof products.$inferSelect;
export type ProductTranslation = Pick<
  typeof productTranslations.$inferSelect,
  'locale' | 'name' | 'description'
>;

const shop = { slug: sellers.slug, name: sellers.name };

const isOnSale = and(eq(products.status, 'active'), eq(sellers.status, 'active'));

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

const selectSummaries = (tx: Database, languages: Languages) => {
  const on = translated(languages);
  return tx
    .select(summary)
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(inRequested, on.requested)
    .leftJoin(inFallback, on.fallback);
};

export type SummaryRow = Awaited<ReturnType<typeof selectSummaries>>[number];

function found(tx: Database, q: string): SQL {
  const wanted = searchText(q);
  const words = sql`websearch_to_tsquery('simple', ${wanted})`;
  const literal = q.replace(/[\\%_]/g, String.raw`\$&`);
  const part = searchText(`%${literal}%`);
  const matches = (name: SQL, vector: SQL) =>
    or(sql`${vector} @@ ${words}`, sql`${name} like ${part}`, sql`${wanted} <% ${name}`);
  const own = tx
    .select({ id: products.id })
    .from(products)
    .where(
      matches(
        searchText(products.name),
        searchVector(products.name, products.description, products.brand),
      ),
    );
  const translations = tx
    .select({ id: productTranslations.productId })
    .from(productTranslations)
    .where(
      matches(
        searchText(productTranslations.name),
        searchVector(productTranslations.name, productTranslations.description),
      ),
    );
  return sql`${products.id} in (${own} union ${translations})`;
}

function relevance(q: string): SQL {
  const wanted = searchText(q);
  return sql`greatest(
    word_similarity(${wanted}, search_text(${products.name})),
    (select max(word_similarity(${wanted}, search_text(t.name)))
     from ${productTranslations} t where t.product_id = ${products.id})
  ) + ts_rank(
    ${searchVector(products.name, products.description, products.brand)},
    websearch_to_tsquery('simple', ${wanted})
  )`;
}

export async function selectProductPage(
  tx: Database,
  query: ListProductsQuery,
  languages: Languages,
): Promise<{ rows: SummaryRow[]; total: number }> {
  const { q, category, seller, minPrice, maxPrice, featured } = query;
  const wanted = and(
    isOnSale,
    q === undefined ? undefined : found(tx, q),
    category === undefined
      ? undefined
      : inArray(products.categoryId, categoriesWithin(tx, category)),
    seller === undefined ? undefined : eq(sellers.slug, seller),
    minPrice === undefined ? undefined : gte(products.priceMinor, minPrice),
    maxPrice === undefined ? undefined : lte(products.priceMinor, maxPrice),
    featured === undefined ? undefined : eq(products.featured, featured),
  );
  const { limit, offset } = pageWindow(query);
  const rows = await selectSummaries(tx, languages)
    .where(wanted)
    .orderBy(
      ...sortOrder(
        query,
        {
          relevance: q === undefined ? products.createdAt : relevance(q),
          created_at: products.createdAt,
          price: products.priceMinor,
          name: text.name,
        },
        products.id,
      ),
    )
    .limit(limit)
    .offset(offset);
  const [counted] = await tx
    .select({ total: count() })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .where(wanted);
  return { rows, total: counted?.total ?? 0 };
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
  const beside =
    parentId === null
      ? undefined
      : inArray(
          products.categoryId,
          tx
            .select({ id: categories.id })
            .from(categories)
            .where(eq(categories.parentId, parentId)),
        );
  return selectSummaries(tx, languages)
    .where(and(isOnSale, ne(products.id, id), or(eq(products.categoryId, categoryId), beside)))
    .orderBy(
      sql`${products.categoryId} = ${categoryId} desc`,
      sql`${products.createdAt} desc`,
      sql`${products.id} desc`,
    )
    .limit(limit);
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
    query.q === undefined ? undefined : found(tx, query.q),
    query.status === undefined ? undefined : eq(products.status, query.status),
  );
  const { limit, offset } = pageWindow(query);
  const columns = {
    updated_at: products.updatedAt,
    name: products.name,
    price: products.priceMinor,
    stock: products.stock,
  };
  const rows = await tx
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
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .where(wanted)
    .orderBy(...sortOrder(query, columns, products.id))
    .limit(limit)
    .offset(offset);
  const [counted] = await tx.select({ total: count() }).from(products).where(wanted);
  return { rows, total: counted?.total ?? 0 };
}

export async function findManaged(
  tx: Database,
  id: string,
  worker: CurrentUser,
  { hold = false } = {},
): Promise<ProductRow | undefined> {
  const query = tx
    .select()
    .from(products)
    .where(and(eq(products.id, id), within(tx, worker)));
  const [row] = await (hold ? query.for('update') : query);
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
): Promise<boolean> {
  const changed = await tx
    .update(products)
    .set({ ...change, version: version + 1, updatedAt: new Date() })
    .where(and(eq(products.id, id), eq(products.version, version)))
    .returning({ id: products.id });
  return changed.length > 0;
}

export async function moveProduct(
  tx: Database,
  id: string,
  from: ProductStatus,
  to: ProductStatus,
): Promise<boolean> {
  const moved = await tx
    .update(products)
    .set({ status: to, version: sql`${products.version} + 1`, updatedAt: new Date() })
    .where(and(eq(products.id, id), eq(products.status, from)))
    .returning({ id: products.id });
  return moved.length > 0;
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

type ImageRow = typeof productImages.$inferSelect;

export async function selectImagesOf(tx: Database, productId: string): Promise<ImageRow[]> {
  return tx
    .select()
    .from(productImages)
    .where(eq(productImages.productId, productId))
    .orderBy(asc(productImages.position), asc(productImages.id));
}

export async function selectFirstImages(
  tx: Database,
  productIds: readonly string[],
): Promise<ImageRow[]> {
  if (productIds.length === 0) return [];
  return tx
    .selectDistinctOn([productImages.productId])
    .from(productImages)
    .where(inArray(productImages.productId, [...productIds]))
    .orderBy(productImages.productId, asc(productImages.position), asc(productImages.id));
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

import { PRODUCT_STATUSES, SELLER_STATUSES } from '@el-marchi/contracts';
import { sql, type SQL } from 'drizzle-orm';
import {
  boolean,
  check,
  customType,
  foreignKey,
  index,
  integer,
  primaryKey,
  snakeCase,
  text,
  timestamp,
  uuid,
  type PgColumn,
} from 'drizzle-orm/pg-core';
import { media } from '../../platform/storage/media.schema.js';
import { userId } from '../identity/identity.schema.js';

const id = () =>
  uuid()
    .primaryKey()
    .default(sql`uuidv7()`);
const moment = () => timestamp({ withTimezone: true }).notNull().defaultNow();

const searchWords = customType<{ data: string }>({ dataType: () => 'tsvector' });

/**
 * A function of the database, made by the migration: text without case, accents or Arabic vowel
 * signs.
 */
export const searchText = (value: PgColumn | SQL | string): SQL => sql`search_text(${value})`;

/**
 * Kept beside the text by the database itself, ready to search: worked out while searching, they
 * were where all the time went.
 */
const forSearch = (words: SQL) => ({
  searchName: text()
    .notNull()
    .generatedAlwaysAs(sql`search_text(name)`),
  searchWords: searchWords()
    .notNull()
    .generatedAlwaysAs(sql`to_tsvector('simple', search_text(${words}))`),
});

export const sellers = snakeCase.table(
  'sellers',
  {
    id: id(),
    ownerId: uuid().notNull().unique().references(userId, { onDelete: 'restrict' }),
    name: text().notNull(),
    slug: text().notNull().unique(),
    status: text({ enum: SELLER_STATUSES }).notNull().default('active'),
    createdAt: moment(),
    updatedAt: moment(),
  },
  (table) => [check('sellers_status_known', sql`${table.status} in ('active', 'suspended')`)],
);

export const categories = snakeCase.table(
  'categories',
  {
    id: id(),
    parentId: uuid(),
    slug: text().notNull().unique(),
    position: integer().notNull().default(0),
    version: integer().notNull().default(1),
    createdAt: moment(),
    updatedAt: moment(),
  },
  (table) => [
    foreignKey({ columns: [table.parentId], foreignColumns: [table.id] }).onDelete('restrict'),
    index('categories_parent_id').on(table.parentId),
    check('categories_not_in_itself', sql`${table.parentId} <> ${table.id}`),
  ],
);

export const categoryTranslations = snakeCase.table(
  'category_translations',
  {
    categoryId: uuid()
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    locale: text().notNull(),
    name: text().notNull(),
  },
  (table) => [primaryKey({ columns: [table.categoryId, table.locale] })],
);

export const products = snakeCase.table(
  'products',
  {
    id: id(),
    sellerId: uuid()
      .notNull()
      .references(() => sellers.id, { onDelete: 'restrict' }),
    categoryId: uuid()
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    slug: text().notNull().unique(),
    status: text({ enum: PRODUCT_STATUSES }).notNull().default('draft'),
    name: text().notNull(),
    description: text().notNull(),
    sourceLocale: text().notNull(),
    brand: text(),
    priceMinor: integer().notNull(),
    currency: text().notNull(),
    stock: integer().notNull().default(0),
    featured: boolean().notNull().default(false),
    version: integer().notNull().default(1),
    createdAt: moment(),
    updatedAt: moment(),
    ...forSearch(sql`name || ' ' || coalesce(brand, '') || ' ' || description`),
  },
  (table) => [
    check('products_status_known', sql`${table.status} in ('draft', 'active', 'archived')`),
    check('products_price_not_negative', sql`${table.priceMinor} >= 0`),
    check('products_stock_not_negative', sql`${table.stock} >= 0`),
    index('products_seller_id').on(table.sellerId),
    index('products_on_sale_newest')
      .on(table.createdAt, table.id)
      .where(sql`status = 'active'`),
    index('products_in_category').on(table.categoryId, table.createdAt, table.id),
    index('products_on_sale_price')
      .on(table.priceMinor, table.id)
      .where(sql`status = 'active'`),
    index('products_search_words').using('gin', table.searchWords),
    index('products_search_name').using('gin', table.searchName.op('gin_trgm_ops')),
  ],
);

export const productTranslations = snakeCase.table(
  'product_translations',
  {
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    locale: text().notNull(),
    name: text().notNull(),
    description: text().notNull(),
    ...forSearch(sql`name || ' ' || description`),
  },
  (table) => [
    primaryKey({ columns: [table.productId, table.locale] }),
    index('product_translations_search_words').using('gin', table.searchWords),
    index('product_translations_search_name').using('gin', table.searchName.op('gin_trgm_ops')),
  ],
);

export const productImages = snakeCase.table(
  'product_images',
  {
    id: id(),
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    mediaId: uuid()
      .notNull()
      .unique()
      .references(() => media.id, { onDelete: 'restrict' }),
    position: integer().notNull(),
  },
  (table) => [index('product_images_position').on(table.productId, table.position)],
);

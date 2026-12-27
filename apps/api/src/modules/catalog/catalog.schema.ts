import { PRODUCT_STATUSES } from '@el-marchi/contracts';
import { sql, type SQL } from 'drizzle-orm';
import {
  boolean,
  check,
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
import { userId } from '../identity/index.js';

const id = () =>
  uuid()
    .primaryKey()
    .default(sql`uuidv7()`);
const moment = () => timestamp({ withTimezone: true }).notNull().defaultNow();

/**
 * A function of the database, made by the migration: text without case, accents or Arabic vowel
 * signs.
 */
export const searchText = (value: PgColumn | SQL | string): SQL => sql`search_text(${value})`;

export const searchVector = (name: PgColumn, description: PgColumn, brand?: PgColumn): SQL =>
  brand
    ? sql`to_tsvector('simple', search_text(${name} || ' ' || coalesce(${brand}, '') || ' ' || ${description}))`
    : sql`to_tsvector('simple', search_text(${name} || ' ' || ${description}))`;

export const sellers = snakeCase.table(
  'sellers',
  {
    id: id(),
    ownerId: uuid().notNull().unique().references(userId, { onDelete: 'restrict' }),
    name: text().notNull(),
    slug: text().notNull().unique(),
    status: text({ enum: ['active', 'suspended'] })
      .notNull()
      .default('active'),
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
  },
  (table) => [
    check('products_status_known', sql`${table.status} in ('draft', 'active', 'archived')`),
    check('products_price_not_negative', sql`${table.priceMinor} >= 0`),
    check('products_stock_not_negative', sql`${table.stock} >= 0`),
    index('products_seller_id').on(table.sellerId),
    index('products_category_id').on(table.categoryId),
    index('products_on_sale_created_at')
      .on(table.createdAt)
      .where(sql`status = 'active'`),
    index('products_on_sale_price')
      .on(table.priceMinor)
      .where(sql`status = 'active'`),
    index('products_words').using('gin', searchVector(table.name, table.description, table.brand)),
    index('products_name_letters').using('gin', sql`search_text(${table.name}) gin_trgm_ops`),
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
  },
  (table) => [
    primaryKey({ columns: [table.productId, table.locale] }),
    index('product_translations_words').using('gin', searchVector(table.name, table.description)),
    index('product_translations_name_letters').using(
      'gin',
      sql`search_text(${table.name}) gin_trgm_ops`,
    ),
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

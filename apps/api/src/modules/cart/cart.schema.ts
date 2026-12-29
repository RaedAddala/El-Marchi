import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, snakeCase, text, uuid } from 'drizzle-orm/pg-core';
import { id, moment, now } from '../../platform/db/columns.js';
import { products } from '../catalog/catalog.schema.js';
import { userId } from '../identity/identity.schema.js';

export const carts = snakeCase.table(
  'carts',
  {
    id: id(),
    userId: uuid().unique().references(userId, { onDelete: 'cascade' }),
    tokenHash: text().unique(),
    expiresAt: moment(),
  },
  (table) => [
    check('carts_one_owner', sql`(${table.userId} is null) <> (${table.tokenHash} is null)`),
    check('carts_guests_expire', sql`(${table.userId} is null) = (${table.expiresAt} is not null)`),
    index('carts_expires_at')
      .on(table.expiresAt)
      .where(sql`user_id is null`),
  ],
);

export const cartLines = snakeCase.table(
  'cart_lines',
  {
    cartId: uuid()
      .notNull()
      .references(() => carts.id, { onDelete: 'cascade' }),
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    quantity: integer().notNull(),
    /** Only to show that the price has changed, never to charge. */
    seenPriceMinor: integer().notNull(),
    createdAt: now(),
  },
  (table) => [
    primaryKey({ columns: [table.cartId, table.productId] }),
    check('cart_lines_quantity_in_range', sql`${table.quantity} between 1 and 99`),
    index('cart_lines_product_id').on(table.productId),
  ],
);

import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  primaryKey,
  snakeCase,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { products } from '../catalog/catalog.schema.js';
import { userId } from '../identity/identity.schema.js';

const moment = () => timestamp({ withTimezone: true }).notNull().defaultNow();

export const carts = snakeCase.table(
  'carts',
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    userId: uuid().unique().references(userId, { onDelete: 'cascade' }),
    /** Of somebody who is not signed in. */
    tokenHash: text().unique(),
    /** Only a guest's cart runs out. */
    expiresAt: timestamp({ withTimezone: true }),
    createdAt: moment(),
    updatedAt: moment(),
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
    /** Only to say that the price has changed since, never to charge. */
    seenPriceMinor: integer().notNull(),
    createdAt: moment(),
    updatedAt: moment(),
  },
  (table) => [
    primaryKey({ columns: [table.cartId, table.productId] }),
    // MAX_LINE_QUANTITY of the contracts.
    check('cart_lines_quantity_in_range', sql`${table.quantity} between 1 and 99`),
    index('cart_lines_product_id').on(table.productId),
  ],
);

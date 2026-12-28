import { sql } from 'drizzle-orm';
import { check, integer, snakeCase, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { sellers } from '../catalog/catalog.schema.js';

/** A shop without a row here cannot be ordered from yet. */
export const shippingTerms = snakeCase.table(
  'shipping_terms',
  {
    sellerId: uuid()
      .primaryKey()
      .references(() => sellers.id, { onDelete: 'cascade' }),
    region: text(),
    city: text().notNull(),
    cityFeeMinor: integer().notNull(),
    regionFeeMinor: integer().notNull(),
    /** Null: it does not deliver outside of its region. */
    countryFeeMinor: integer(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'shipping_terms_fees_not_negative',
      sql`${table.cityFeeMinor} >= 0 and ${table.regionFeeMinor} >= 0 and ${table.countryFeeMinor} >= 0`,
    ),
  ],
);

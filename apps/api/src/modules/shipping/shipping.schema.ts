import { sql } from 'drizzle-orm';
import { check, integer, snakeCase, text, uuid } from 'drizzle-orm/pg-core';
import { sellers } from '../catalog/catalog.schema.js';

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
    countryFeeMinor: integer(),
  },
  (table) => [
    check(
      'shipping_terms_fees_not_negative',
      sql`${table.cityFeeMinor} >= 0 and ${table.regionFeeMinor} >= 0 and ${table.countryFeeMinor} >= 0`,
    ),
  ],
);

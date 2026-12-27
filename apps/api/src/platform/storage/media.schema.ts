import { sql } from 'drizzle-orm';
import { boolean, integer, jsonb, snakeCase, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export interface StoredVariant {
  readonly width: number;
  readonly height: number;
  readonly size: number;
}

/** New content is a new row with a new key: of a row, only `has_avif` ever changes. */
export const media = snakeCase.table('media', {
  id: uuid()
    .primaryKey()
    .default(sql`uuidv7()`),
  /** A variant is stored at `<key>-<width>.webp`, and beside it as `.avif`. */
  key: text().notNull().unique(),
  mime: text().notNull(),
  size: integer().notNull(),
  width: integer().notNull(),
  height: integer().notNull(),
  checksum: text().notNull(),
  variants: jsonb().$type<readonly StoredVariant[]>().notNull(),
  hasAvif: boolean().notNull().default(false),
  /** Who uploaded it; null when the application did. Not a foreign key: platform tables know nothing of the modules. */
  ownerId: uuid(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

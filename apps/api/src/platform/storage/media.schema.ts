import { sql } from 'drizzle-orm';
import { integer, jsonb, snakeCase, text, timestamp, uuid } from 'drizzle-orm/pg-core';

interface StoredVariant {
  readonly width: number;
  readonly height: number;
  readonly size: number;
}

/** A row is never changed: new content is a new row with a new key. */
export const media = snakeCase.table('media', {
  id: uuid()
    .primaryKey()
    .default(sql`uuidv7()`),
  /** A variant is stored at `<key>-<width>.webp`. */
  key: text().notNull().unique(),
  mime: text().notNull(),
  size: integer().notNull(),
  width: integer().notNull(),
  height: integer().notNull(),
  checksum: text().notNull(),
  variants: jsonb().$type<readonly StoredVariant[]>().notNull(),
  /** Who uploaded it; null when the application did. Not a foreign key: platform tables know nothing of the modules. */
  ownerId: uuid(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

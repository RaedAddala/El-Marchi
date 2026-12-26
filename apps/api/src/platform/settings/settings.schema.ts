import { jsonb, snakeCase, text, timestamp, uuid } from 'drizzle-orm/pg-core';

/**
 * Runtime settings an administrator changes from the dashboard, one row per
 * setting that differs from its default.
 */
export const settings = snakeCase.table('settings', {
  key: text().primaryKey(),
  value: jsonb().notNull(),
  /** Who last changed it. Not a foreign key: platform tables know nothing of the modules. */
  updatedBy: uuid(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

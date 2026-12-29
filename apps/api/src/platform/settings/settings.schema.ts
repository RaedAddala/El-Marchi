import { jsonb, snakeCase, text } from 'drizzle-orm/pg-core';

export const settings = snakeCase.table('settings', {
  key: text().primaryKey(),
  value: jsonb().notNull(),
});

import { boolean, integer, snakeCase, text } from 'drizzle-orm/pg-core';
import { id } from '../db/columns.js';

export const media = snakeCase.table('media', {
  id: id(),
  key: text().notNull().unique(),
  widths: integer().array().notNull(),
  hasAvif: boolean().notNull().default(false),
});

import { sql } from 'drizzle-orm';
import { timestamp, uuid } from 'drizzle-orm/pg-core';

export const id = () =>
  uuid()
    .primaryKey()
    .default(sql`uuidv7()`);

export const moment = () => timestamp({ withTimezone: true });

export const now = () => moment().notNull().defaultNow();

export type Fields<Columns> = readonly [keyof Columns & string, ...(keyof Columns & string)[]];

export function only<Columns extends object, Named extends Fields<Columns>>(
  columns: Columns,
  names: Named,
): Pick<Columns, Named[number]> {
  return Object.fromEntries(names.map((name) => [name, columns[name]])) as Pick<
    Columns,
    Named[number]
  >;
}

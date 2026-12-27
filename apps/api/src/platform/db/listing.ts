import type { Page, PageQuery, SortQuery } from '@el-marchi/contracts';
import { asc, desc, ilike, or, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';

export function pageWindow(query: PageQuery): { limit: number; offset: number } {
  return { limit: query.pageSize, offset: (query.page - 1) * query.pageSize };
}

export function toPage<Item>(
  items: Item[],
  count: Pick<Page<Item>, 'total' | 'isTotalCapped'>,
  query: PageQuery,
): Page<Item> {
  return { items, ...count, page: query.page, pageSize: query.pageSize };
}

/**
 * A name from the query can never reach SQL on its own. `tiebreaker`, a unique column, keeps
 * the order of equal rows stable from one page to the next.
 */
export function sortOrder<Field extends string>(
  query: SortQuery<Field>,
  columns: Readonly<Record<Field, PgColumn | SQL>>,
  tiebreaker: PgColumn,
): SQL[] {
  const direction = query.order === 'desc' ? desc : asc;
  return [direction(columns[query.sort]), direction(tiebreaker)];
}

/** For `like`: `%` and `_` typed by a person are not wildcards. */
export const escaped = (text: string): string => text.replace(/[\\%_]/g, String.raw`\$&`);

export const containing = (text: string): string => `%${escaped(text)}%`;

export function containsText(
  text: string | undefined,
  columns: readonly [PgColumn, ...PgColumn[]],
): SQL | undefined {
  if (!text) return undefined;
  return or(...columns.map((column) => ilike(column, containing(text))));
}

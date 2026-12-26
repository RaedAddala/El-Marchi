import type { Page, PageQuery, SortQuery } from '@el-marchi/contracts';
import { asc, desc, ilike, or, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';

/** The rows a page query asks for. */
export function pageWindow(query: PageQuery): { limit: number; offset: number } {
  return { limit: query.pageSize, offset: (query.page - 1) * query.pageSize };
}

/** Wraps one page of rows in the envelope every list endpoint returns. */
export function toPage<Item>(items: Item[], total: number, query: PageQuery): Page<Item> {
  return { items, total, page: query.page, pageSize: query.pageSize };
}

/**
 * The `ORDER BY` for a list query. `columns` maps every sort name the contract
 * offers to the column it means, so a name can never reach SQL on its own.
 * `tiebreaker` (a unique column, usually the id) keeps the order of equal rows
 * stable from one page to the next.
 */
export function sortOrder<Field extends string>(
  query: SortQuery<Field>,
  columns: Readonly<Record<Field, PgColumn | SQL>>,
  tiebreaker: PgColumn,
): SQL[] {
  const direction = query.order === 'desc' ? desc : asc;
  return [direction(columns[query.sort]), direction(tiebreaker)];
}

/**
 * A condition matching rows where any of `columns` contains the search text,
 * ignoring case. The text is matched literally: `%` and `_` typed by a person
 * are not wildcards. Returns nothing when there is no text to search for.
 */
export function containsText(
  text: string | undefined,
  columns: readonly [PgColumn, ...PgColumn[]],
): SQL | undefined {
  if (!text) return undefined;
  const literal = text.replace(/[\\%_]/g, String.raw`\$&`);
  return or(...columns.map((column) => ilike(column, `%${literal}%`)));
}

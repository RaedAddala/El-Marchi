import type { Page, PageQuery, SortQuery } from '@el-marchi/contracts';
import { asc, desc, ilike, or, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';

export function pageWindow(query: PageQuery): { limit: number; offset: number } {
  return { limit: query.pageSize, offset: (query.page - 1) * query.pageSize };
}

interface Rows<Row> {
  limit(limit: number): { offset(offset: number): PromiseLike<Row[]> };
}

export async function pageOf<Row>(
  query: PageQuery,
  wanted: Rows<Row>,
  count: PromiseLike<number>,
): Promise<{ rows: Row[]; total: number }> {
  const { limit, offset } = pageWindow(query);
  const [rows, total] = await Promise.all([wanted.limit(limit).offset(offset), count]);
  return { rows, total };
}

export function toPage<Item>(
  items: Item[],
  count: Pick<Page<Item>, 'total' | 'isTotalCapped'>,
  query: PageQuery,
): Page<Item> {
  return { items, ...count, page: query.page, pageSize: query.pageSize };
}

/** `tiebreaker`, a unique column, keeps equal rows in order from page to page. */
export function sortOrder<Field extends string>(
  query: SortQuery<Field>,
  columns: Readonly<Record<Field, PgColumn | SQL>>,
  tiebreaker: PgColumn,
): SQL[] {
  const direction = query.order === 'desc' ? desc : asc;
  return [direction(columns[query.sort]), direction(tiebreaker)];
}

export const escaped = (text: string): string => text.replace(/[\\%_]/g, String.raw`\$&`);

export const containing = (text: string): string => `%${escaped(text)}%`;

export function containsText(
  text: string | undefined,
  columns: readonly [PgColumn, ...PgColumn[]],
): SQL | undefined {
  if (!text) return undefined;
  return or(...columns.map((column) => ilike(column, containing(text))));
}

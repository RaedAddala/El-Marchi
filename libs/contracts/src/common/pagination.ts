import * as z from 'zod';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
/** Pages past this one are refused: a list that long is narrowed with a filter, not walked. */
export const MAX_PAGE = 10_000;

/**
 * Paging parameters accepted by every list endpoint. Pages count from 1.
 * Query-string values arrive as text, so both fields are coerced to numbers.
 *
 * Every field of a query contract says what it is with `.describe()`: the API
 * description shows that text next to the parameter, and cannot be generated
 * for a field without one.
 */
export const pageQuerySchema = z.object({
  page: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_PAGE)
    .default(1)
    .describe('Which page of the list to return. Pages count from 1.'),
  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_PAGE_SIZE)
    .default(DEFAULT_PAGE_SIZE)
    .describe('How many items a page holds.'),
});

export type PageQuery = z.infer<typeof pageQuerySchema>;

/**
 * Envelope returned by every list endpoint, for the given item schema. Around
 * an item named `Product` it is named `ProductPage`.
 */
export function pageSchema<Item extends z.ZodType>(item: Item) {
  const page = z.object({
    items: z.array(item),
    total: z.int().min(0),
    page: z.int().min(1).max(MAX_PAGE),
    pageSize: z.int().min(1).max(MAX_PAGE_SIZE),
  });
  const itemName = z.globalRegistry.get(item)?.id;
  return itemName === undefined ? page : page.meta({ id: `${itemName}Page` });
}

export interface Page<Item> {
  items: Item[];
  total: number;
  page: number;
  pageSize: number;
}

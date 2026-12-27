import * as z from 'zod/mini';

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
export const MAX_PAGE = 10_000;

export const pageQuerySchema = z.object({
  page: z._default(z.coerce.number().check(z.int(), z.minimum(1), z.maximum(MAX_PAGE)), 1),
  pageSize: z._default(
    z.coerce.number().check(z.int(), z.minimum(1), z.maximum(MAX_PAGE_SIZE)),
    DEFAULT_PAGE_SIZE,
  ),
});

export type PageQuery = z.infer<typeof pageQuerySchema>;

export function pageSchema<Item extends z.core.$ZodType>(item: Item) {
  return z.object({
    items: z.array(item),
    total: z.int().check(z.minimum(0)),
    /** There are more than `total`; they were not counted. */
    isTotalCapped: z.optional(z.boolean()),
    page: z.int().check(z.minimum(1), z.maximum(MAX_PAGE)),
    pageSize: z.int().check(z.minimum(1)),
  });
}

export interface Page<Item> {
  items: Item[];
  total: number;
  isTotalCapped?: boolean | undefined;
  page: number;
  pageSize: number;
}

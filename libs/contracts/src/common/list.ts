import * as z from 'zod';
import { pageQuerySchema } from './pagination.js';

export const MAX_SEARCH_LENGTH = 100;

export const sortOrderSchema = z.enum(['asc', 'desc']);

export type SortOrder = z.infer<typeof sortOrderSchema>;

/**
 * Query of a list endpoint that can be sorted: paging plus `sort` and `order`.
 * `sort` accepts only the names listed here, so a client can never sort by a
 * column the endpoint did not offer. The first name is the default.
 */
export function listQuerySchema<const Field extends string>(
  sortFields: readonly [Field, ...Field[]],
  defaultOrder: SortOrder = 'asc',
) {
  return pageQuerySchema.extend({
    sort: z.enum(sortFields).default(sortFields[0]).describe('The field the list is sorted by.'),
    order: sortOrderSchema
      .default(defaultOrder)
      .describe('Whether the list is sorted ascending or descending.'),
  });
}

/** The parsed sorting part of a list query. */
export interface SortQuery<Field extends string = string> {
  sort: Field;
  order: SortOrder;
}

/**
 * Free-text search of a list endpoint; add it with `.extend(searchQuerySchema.shape)`.
 * Which columns the text is matched against is decided by the server.
 */
export const searchQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(1)
    .max(MAX_SEARCH_LENGTH)
    .optional()
    .describe('Text to search for. Only items that contain it are listed.'),
});

export type SearchQuery = z.infer<typeof searchQuerySchema>;

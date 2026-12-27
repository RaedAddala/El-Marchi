import * as z from 'zod/mini';
import { pageQuerySchema } from './pagination.js';

export const MAX_SEARCH_LENGTH = 100;

const sortOrderSchema = z.enum(['asc', 'desc']);

type SortOrder = z.infer<typeof sortOrderSchema>;

export function listQuerySchema<const Field extends string>(
  sortFields: readonly [Field, ...Field[]],
  defaultOrder: SortOrder = 'asc',
) {
  return z.extend(pageQuerySchema, {
    sort: z._default(z.enum(sortFields), sortFields[0]),
    order: z._default(sortOrderSchema, defaultOrder),
  });
}

export interface SortQuery<Field extends string = string> {
  sort: Field;
  order: SortOrder;
}

export const searchQuerySchema = z.object({
  q: z.optional(z.string().check(z.trim(), z.minLength(1), z.maxLength(MAX_SEARCH_LENGTH))),
});

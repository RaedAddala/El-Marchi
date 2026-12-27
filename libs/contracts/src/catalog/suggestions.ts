import * as z from 'zod/mini';
import { MAX_SEARCH_LENGTH } from '../common/list.js';
import { slugSchema } from '../common/slug.js';
import { productImageSchema } from './image.js';

/** One letter begins half of all words. */
export const MIN_SUGGESTION_LENGTH = 2;

export const suggestionsQuerySchema = z.object({
  q: z.string().check(z.trim(), z.minLength(MIN_SUGGESTION_LENGTH), z.maxLength(MAX_SEARCH_LENGTH)),
});

export type SuggestionsQuery = z.infer<typeof suggestionsQuerySchema>;

export const suggestionsSchema = z.object({
  products: z.array(
    z.object({ slug: slugSchema, name: z.string(), image: z.nullable(productImageSchema) }),
  ),
  categories: z.array(z.object({ slug: slugSchema, name: z.string() })),
});

export type Suggestions = z.infer<typeof suggestionsSchema>;

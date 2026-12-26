import * as z from 'zod';

/** Longest slug the API accepts. */
export const MAX_SLUG_LENGTH = 120;

/**
 * The readable name a record has in a URL, next to its id: lower-case letters
 * and digits, in groups joined by single hyphens, as in `brass-lamp-2`.
 */
export const slugSchema = z
  .string()
  .min(1)
  .max(MAX_SLUG_LENGTH)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export type Slug = z.infer<typeof slugSchema>;

import * as z from 'zod/mini';

export const MAX_SLUG_LENGTH = 120;

export const slugSchema = z
  .string()
  .check(z.minLength(1), z.maxLength(MAX_SLUG_LENGTH), z.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/));

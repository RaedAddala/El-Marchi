import * as z from 'zod/mini';

export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';

const MAX_IDEMPOTENCY_KEY_LENGTH = 128;

export const idempotencyKeySchema = z
  .string()
  .check(z.minLength(1), z.maxLength(MAX_IDEMPOTENCY_KEY_LENGTH), z.regex(/^[\x21-\x7E]*$/));

export const REQUEST_ID_HEADER = 'X-Request-Id';

/** Required on every change: a form on another site cannot send a header. */
export const CSRF_HEADER = 'X-CSRF-Protection';
export const CSRF_HEADER_VALUE = '1';

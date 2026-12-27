import * as z from 'zod/mini';

export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';

export const MAX_IDEMPOTENCY_KEY_LENGTH = 128;

export const idempotencyKeySchema = z
  .string()
  .check(z.minLength(1), z.maxLength(MAX_IDEMPOTENCY_KEY_LENGTH), z.regex(/^[\x21-\x7E]*$/));

export const REQUEST_ID_HEADER = 'X-Request-Id';

/**
 * Header, with the value `1`, on every request that changes something. A form
 * on another site can send a request with the visitor's cookies, but cannot
 * add a header to it.
 */
export const CSRF_HEADER = 'X-CSRF-Protection';
export const CSRF_HEADER_VALUE = '1';

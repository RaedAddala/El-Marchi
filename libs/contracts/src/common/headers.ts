import * as z from 'zod';

/** Header that makes a repeated write return the first result instead of acting twice. */
export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';

/** Longest idempotency key the API accepts. A UUID is the expected value. */
export const MAX_IDEMPOTENCY_KEY_LENGTH = 128;

/**
 * An idempotency key: printable ASCII without spaces. It is taken as it is
 * sent, so quotes around it are part of the key.
 */
export const idempotencyKeySchema = z
  .string()
  .min(1)
  .max(MAX_IDEMPOTENCY_KEY_LENGTH)
  .regex(/^[\x21-\x7E]*$/);

/** Header carrying the id of a request; also returned as `requestId` in a problem. */
export const REQUEST_ID_HEADER = 'X-Request-Id';

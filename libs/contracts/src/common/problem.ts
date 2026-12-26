import * as z from 'zod';

/** Media type of every error response (RFC 9457). */
export const PROBLEM_CONTENT_TYPE = 'application/problem+json';

/** Values a client substitutes into the translated message for a code. */
const problemParamsSchema = z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]));

/**
 * Codes the API's own plumbing answers with. Feature modules add theirs next
 * to their contracts; the web app translates every code it can receive.
 */
export const PROBLEM_CODES = {
  badRequest: 'bad_request',
  validationFailed: 'validation_failed',
  invalidId: 'invalid_id',
  idempotencyKeyRequired: 'idempotency_key_required',
  idempotencyKeyInvalid: 'idempotency_key_invalid',
  unauthenticated: 'unauthenticated',
  forbidden: 'forbidden',
  notFound: 'not_found',
  methodNotAllowed: 'method_not_allowed',
  conflict: 'conflict',
  preconditionFailed: 'precondition_failed',
  payloadTooLarge: 'payload_too_large',
  unsupportedMediaType: 'unsupported_media_type',
  preconditionRequired: 'precondition_required',
  tooManyRequests: 'too_many_requests',
  internalError: 'internal_error',
  serviceUnavailable: 'service_unavailable',
} as const;

/** One invalid field of a request. */
export const fieldErrorSchema = z
  .object({
    /** Dot-separated path of the field in the request, for example `address.city`. */
    path: z.string(),
    /** Where the field was sent. */
    in: z.enum(['body', 'query', 'path', 'header']),
    /** What is wrong with it, for example `too_small` or `invalid_format`. */
    code: z.string(),
    params: problemParamsSchema.optional(),
  })
  .meta({ id: 'FieldError' });

export type FieldError = z.infer<typeof fieldErrorSchema>;

/**
 * Body of every error response: RFC 9457 problem details plus a stable `code`.
 *
 * Clients choose what to show from `code`, `params` and `errors`. `title` and
 * `detail` are for people reading logs and are never shown to users.
 *
 * Like every contract a route sends or receives, it has a name (`id`), under
 * which the API description lists it once and refers to it everywhere else.
 */
export const problemSchema = z
  .object({
    type: z.string(),
    title: z.string(),
    status: z.int().min(400).max(599),
    code: z.string(),
    detail: z.string().optional(),
    instance: z.string().optional(),
    /** Id of the failed request, also in the `X-Request-Id` header; quote it when reporting. */
    requestId: z.string().optional(),
    params: problemParamsSchema.optional(),
    errors: z.array(fieldErrorSchema).optional(),
  })
  .meta({ id: 'Problem' });

export type Problem = z.infer<typeof problemSchema>;

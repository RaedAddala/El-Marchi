import * as z from 'zod/mini';

export const PROBLEM_CONTENT_TYPE = 'application/problem+json';

const problemParamsSchema = z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]));

export const PROBLEM_CODES = {
  badRequest: 'bad_request',
  validationFailed: 'validation_failed',
  invalidId: 'invalid_id',
  idempotencyKeyRequired: 'idempotency_key_required',
  idempotencyKeyInvalid: 'idempotency_key_invalid',
  unauthenticated: 'unauthenticated',
  forbidden: 'forbidden',
  recentAuthRequired: 'recent_auth_required',
  csrfRejected: 'csrf_rejected',
  notFound: 'not_found',
  methodNotAllowed: 'method_not_allowed',
  conflict: 'conflict',
  invalidTransition: 'invalid_transition',
  preconditionFailed: 'precondition_failed',
  payloadTooLarge: 'payload_too_large',
  unsupportedMediaType: 'unsupported_media_type',
  preconditionRequired: 'precondition_required',
  tooManyRequests: 'too_many_requests',
  internalError: 'internal_error',
  serviceUnavailable: 'service_unavailable',
} as const;

const fieldErrorSchema = z.object({
  path: z.string(),
  in: z.enum(['body', 'query', 'path', 'header']),
  code: z.string(),
  params: z.optional(problemParamsSchema),
});

export type FieldError = z.infer<typeof fieldErrorSchema>;

export const problemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.int().check(z.minimum(400), z.maximum(599)),
  code: z.string(),
  detail: z.optional(z.string()),
  instance: z.optional(z.string()),
  requestId: z.optional(z.string()),
  params: z.optional(problemParamsSchema),
  errors: z.optional(z.array(fieldErrorSchema)),
});

export type Problem = z.infer<typeof problemSchema>;

import * as z from 'zod';

/** Media type of every error response (RFC 9457). */
export const PROBLEM_CONTENT_TYPE = 'application/problem+json';

/** Values a client substitutes into the translated message for a code. */
const problemParamsSchema = z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]));

/** One invalid field of a request. */
export const fieldErrorSchema = z.object({
  /** Dot-separated path of the field in the request, for example `address.city`. */
  path: z.string(),
  code: z.string(),
  params: problemParamsSchema.optional(),
});

export type FieldError = z.infer<typeof fieldErrorSchema>;

/**
 * Body of every error response: RFC 9457 problem details plus a stable `code`.
 *
 * Clients choose what to show from `code`, `params` and `errors`. `title` and
 * `detail` are for people reading logs and are never shown to users.
 */
export const problemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.int().min(400).max(599),
  code: z.string(),
  detail: z.string().optional(),
  instance: z.string().optional(),
  params: problemParamsSchema.optional(),
  errors: z.array(fieldErrorSchema).optional(),
});

export type Problem = z.infer<typeof problemSchema>;

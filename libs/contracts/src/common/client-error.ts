import * as z from 'zod/mini';

/** A fault in somebody's browser. Neither who they are nor what they typed. */
export const clientErrorSchema = z.object({
  message: z.string().check(z.maxLength(300)),
  stack: z.string().check(z.maxLength(2000)),
  /** Without what comes after `?` or `#`. */
  page: z.string().check(z.maxLength(300)),
  /** The name of the main script, which changes with every build. */
  version: z.string().check(z.maxLength(100)),
});

export type ClientError = z.infer<typeof clientErrorSchema>;

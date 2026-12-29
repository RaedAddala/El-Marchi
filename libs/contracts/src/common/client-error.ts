import * as z from 'zod/mini';

/** Neither who they are nor what they typed. */
export const clientErrorSchema = z.object({
  message: z.string().check(z.maxLength(300)),
  stack: z.string().check(z.maxLength(2000)),
  page: z.string().check(z.maxLength(300)),
  version: z.string().check(z.maxLength(100)),
});

export type ClientError = z.infer<typeof clientErrorSchema>;

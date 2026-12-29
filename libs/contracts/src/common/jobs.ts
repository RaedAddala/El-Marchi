import * as z from 'zod/mini';

/** Without its data, which can name a person. */
export const failedJobSchema = z.object({
  id: z.uuid(),
  job: z.string(),
  reason: z.string(),
  tries: z.int(),
  failedAt: z.iso.datetime(),
});

export type FailedJob = z.infer<typeof failedJobSchema>;

export const retryJobsSchema = z.object({
  ids: z.optional(z.array(z.uuid()).check(z.minLength(1), z.maxLength(100))),
});

export type RetryJobs = z.infer<typeof retryJobsSchema>;

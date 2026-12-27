import * as z from 'zod/mini';

/** What was given up after its last try. Its data is left out: it can name a person. */
export const failedJobSchema = z.object({
  id: z.uuid(),
  job: z.string(),
  reason: z.string(),
  tries: z.int(),
  failedAt: z.iso.datetime(),
});

export type FailedJob = z.infer<typeof failedJobSchema>;

/** Without `ids`, all of them. */
export const retryJobsSchema = z.object({
  ids: z.optional(z.array(z.uuid()).check(z.minLength(1), z.maxLength(100))),
});

export type RetryJobs = z.infer<typeof retryJobsSchema>;

export const retriedJobsSchema = z.object({ retried: z.int().check(z.minimum(0)) });

export type RetriedJobs = z.infer<typeof retriedJobsSchema>;

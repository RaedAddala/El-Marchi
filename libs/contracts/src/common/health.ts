import * as z from 'zod';

/** Answer of `GET /api/v1/health`. */
export const healthSchema = z.object({
  status: z.literal('ok'),
});

export type Health = z.infer<typeof healthSchema>;

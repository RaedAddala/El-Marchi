import * as z from 'zod/mini';

export const sessionSchema = z.object({
  id: z.uuid(),
  current: z.boolean(),
  address: z.nullable(z.string()),
  userAgent: z.nullable(z.string()),
  createdAt: z.iso.datetime(),
  lastSeenAt: z.iso.datetime(),
});

export type Session = z.infer<typeof sessionSchema>;

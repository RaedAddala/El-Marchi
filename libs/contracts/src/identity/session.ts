import * as z from 'zod';

export const sessionSchema = z.object({
  id: z.uuid(),
  current: z.boolean(),
  address: z.string().nullable(),
  userAgent: z.string().nullable(),
  createdAt: z.iso.datetime(),
  lastSeenAt: z.iso.datetime(),
});

export type Session = z.infer<typeof sessionSchema>;

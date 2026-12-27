import * as z from 'zod/mini';
import { personNameSchema, phoneSchema } from './fields.js';
import { roleSchema } from './roles.js';

export const accountSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  /** Whether the person has shown that the address is theirs. Always true in a store without mail. */
  emailVerified: z.boolean(),
  twoFactorEnabled: z.boolean(),
  name: z.string(),
  phone: z.nullable(z.string()),
  birthDate: z.nullable(z.iso.date()),
  locale: z.string(),
  roles: z.array(roleSchema),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type Account = z.infer<typeof accountSchema>;

export const changeTwoFactorSchema = z.object({ enabled: z.boolean() });

export type ChangeTwoFactor = z.infer<typeof changeTwoFactorSchema>;

/** Only the fields sent change; `null` clears the phone number or the birth date. */
export const updateAccountSchema = z.object({
  name: z.optional(personNameSchema),
  phone: z.optional(z.nullable(phoneSchema)),
  birthDate: z.optional(z.nullable(z.iso.date())),
  locale: z.optional(z.string().check(z.maxLength(35))),
});

export type UpdateAccount = z.infer<typeof updateAccountSchema>;

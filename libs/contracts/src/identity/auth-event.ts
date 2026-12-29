import * as z from 'zod/mini';
import { idSchema } from '../common/id.js';
import { pageQuerySchema } from '../common/pagination.js';

export const AUTH_EVENT_TYPES = [
  'signed_up',
  'signed_in',
  'sign_in_failed',
  'signed_out',
  'signed_out_everywhere',
  'session_revoked',
  'session_replayed',
  'password_changed',
  'email_confirmed',
  'email_changed',
  'two_factor_enabled',
  'two_factor_disabled',
  'two_factor_failed',
  'password_reset',
  'roles_changed',
  'account_disabled',
  'account_enabled',
  'security_settings_changed',
] as const;

const authEventTypeSchema = z.enum(AUTH_EVENT_TYPES);

export type AuthEventType = z.infer<typeof authEventTypeSchema>;

export const activitySchema = z.object({
  id: z.uuid(),
  type: authEventTypeSchema,
  address: z.nullable(z.string()),
  userAgent: z.nullable(z.string()),
  createdAt: z.iso.datetime(),
});

export type Activity = z.infer<typeof activitySchema>;

const personSchema = z.nullable(z.object({ id: z.uuid(), email: z.string() }));

export const authEventSchema = z.extend(activitySchema, {
  user: personSchema,
  actor: personSchema,
});

export type AuthEvent = z.infer<typeof authEventSchema>;

export const listAuthEventsQuerySchema = z.extend(pageQuerySchema, {
  userId: z.optional(idSchema),
  type: z.optional(authEventTypeSchema),
});

export type ListAuthEventsQuery = z.infer<typeof listAuthEventsQuerySchema>;

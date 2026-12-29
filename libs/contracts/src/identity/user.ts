import * as z from 'zod/mini';
import { searchQuerySchema } from '../common/list.js';
import { pageQuerySchema } from '../common/pagination.js';
import { newPasswordSchema } from './fields.js';
import { ROLES, roleSchema } from './roles.js';

const userStatusSchema = z.enum(['active', 'disabled']);

export type UserStatus = z.infer<typeof userStatusSchema>;

export const userSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  name: z.string(),
  phone: z.nullable(z.string()),
  roles: z.array(roleSchema),
  status: userStatusSchema,
});

export type User = z.infer<typeof userSchema>;

export const userSummarySchema = z.extend(z.omit(userSchema, { phone: true }), {
  createdAt: z.iso.datetime(),
});

export type UserSummary = z.infer<typeof userSummarySchema>;

export const listUsersQuerySchema = z.extend(z.extend(pageQuerySchema, searchQuerySchema.shape), {
  role: z.optional(roleSchema),
  status: z.optional(userStatusSchema),
});

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

export const updateUserSchema = z.object({
  roles: z.array(roleSchema).check(
    z.minLength(1),
    z.maxLength(ROLES.length),
    z.refine((roles) => new Set(roles).size === roles.length, { error: 'names a role twice' }),
  ),
});

export type UpdateUser = z.infer<typeof updateUserSchema>;

export const resetUserPasswordSchema = z.object({ newPassword: newPasswordSchema });

export type ResetUserPassword = z.infer<typeof resetUserPasswordSchema>;

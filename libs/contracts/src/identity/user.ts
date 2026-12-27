import * as z from 'zod';
import { listQuerySchema, searchQuerySchema } from '../common/list.js';
import { newPasswordSchema } from './fields.js';
import { ROLES, roleSchema } from './roles.js';

const userStatusSchema = z.enum(['active', 'disabled']);

export type UserStatus = z.infer<typeof userStatusSchema>;

export const userSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  name: z.string(),
  phone: z.string().nullable(),
  locale: z.string(),
  roles: z.array(roleSchema),
  status: userStatusSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type User = z.infer<typeof userSchema>;

export const listUsersQuerySchema = listQuerySchema(['created_at', 'email', 'name'], 'desc')
  .extend(searchQuerySchema.shape)
  .extend({
    role: roleSchema.optional(),
    status: userStatusSchema.optional(),
  });

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

export const updateUserSchema = z.object({
  roles: z
    .array(roleSchema)
    .min(1)
    .max(ROLES.length)
    .refine((roles) => new Set(roles).size === roles.length, { error: 'names a role twice' }),
});

export type UpdateUser = z.infer<typeof updateUserSchema>;

export const resetUserPasswordSchema = z.object({ newPassword: newPasswordSchema });

export type ResetUserPassword = z.infer<typeof resetUserPasswordSchema>;

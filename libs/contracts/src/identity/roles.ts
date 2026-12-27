import * as z from 'zod/mini';

export const ROLES = ['admin', 'manager', 'seller', 'customer'] as const;

export const roleSchema = z.enum(ROLES);

export type Role = z.infer<typeof roleSchema>;

const STAFF_ROLES = ['admin', 'manager'] as const satisfies readonly Role[];

export function isStaff(roles: readonly Role[]): boolean {
  return roles.some((role) => (STAFF_ROLES as readonly Role[]).includes(role));
}

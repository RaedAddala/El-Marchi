import * as z from 'zod/mini';

export const twoFactorModeSchema = z.enum(['off', 'optional', 'required']);

export type TwoFactorMode = z.infer<typeof twoFactorModeSchema>;

export const securitySettingsSchema = z.object({
  twoFactor: twoFactorModeSchema,
  twoFactorAvailable: z.boolean(),
});

export type SecuritySettings = z.infer<typeof securitySettingsSchema>;

export const updateSecuritySettingsSchema = z.object({ twoFactor: twoFactorModeSchema });

export type UpdateSecuritySettings = z.infer<typeof updateSecuritySettingsSchema>;

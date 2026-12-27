import * as z from 'zod/mini';
import { twoFactorModeSchema } from '../identity/security-settings.js';

export const storeConfigSchema = z.object({
  name: z.string(),
  currency: z.string(),
  country: z.string(),
  timeZone: z.string(),
  locales: z.array(z.string()).check(z.minLength(1)),
  defaultLocale: z.string(),
  mailEnabled: z.boolean(),
  twoFactor: twoFactorModeSchema,
  paymentProviders: z.array(z.string()),
});

export type StoreConfig = z.infer<typeof storeConfigSchema>;

import * as z from 'zod';

/**
 * Answer of `GET /api/v1/config`: what this deployment is and what it has
 * switched on. Everything here is public and comes from the environment.
 */
export const storeConfigSchema = z
  .object({
    name: z.string(),
    /** ISO 4217 code of the one currency every price is in. */
    currency: z.string(),
    /** ISO 3166-1 alpha-2 code of the country the store operates in. */
    country: z.string(),
    /** Codes of the languages on offer, in the order they are listed to people. */
    locales: z.array(z.string()).min(1),
    defaultLocale: z.string(),
    /** False when no SMTP server is configured; everything that needs mail is then unavailable. */
    mailEnabled: z.boolean(),
    /** Ids of the payment providers that are switched on. */
    paymentProviders: z.array(z.string()),
  })
  .meta({ id: 'StoreConfig' });

export type StoreConfig = z.infer<typeof storeConfigSchema>;

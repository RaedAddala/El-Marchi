import * as z from 'zod/mini';

/** In the smallest unit of the currency: 118.000 TND is 118000, 9.99 EUR is 999. */
export const moneySchema = z.object({
  amount: z.int().check(z.minimum(0)),
  currency: z.string(),
});

export type Money = z.infer<typeof moneySchema>;

export const MAX_AMOUNT = 2_147_483_647;

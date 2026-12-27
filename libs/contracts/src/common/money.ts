import * as z from 'zod/mini';

/** An amount in the smallest unit of its currency: 118.000 TND is 118000, 9.99 EUR is 999. */
export const moneySchema = z.object({
  amount: z.int().check(z.minimum(0)),
  currency: z.string(),
});

/** The largest amount the API stores: the largest `integer` of PostgreSQL. */
export const MAX_AMOUNT = 2_147_483_647;

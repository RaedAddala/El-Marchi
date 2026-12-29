import * as z from 'zod/mini';
import { moneySchema } from '../common/money.js';
import { sellerOrderStateSchema } from './order.js';

const count = z.int().check(z.minimum(0));

export const orderCountsSchema = z.object({
  items: z.array(z.object({ state: sellerOrderStateSchema, count })),
});

export type OrderCounts = z.infer<typeof orderCountsSchema>;

const MAX_DAYS = 366;
const DAY_MS = 86_400_000;

export const salesQuerySchema = z.object({ from: z.iso.date(), to: z.iso.date() }).check(
  z.refine(
    ({ from, to }) => {
      const days = (Date.parse(to) - Date.parse(from)) / DAY_MS + 1;
      return days >= 1 && days <= MAX_DAYS;
    },
    { path: ['to'], error: 'is before the first day, or more than a year after it' },
  ),
);

export type SalesQuery = z.infer<typeof salesQuerySchema>;

export const salesSchema = z.object({
  days: z.array(z.object({ day: z.iso.date(), orders: count, sold: moneySchema })),
  shops: z.array(
    z.object({
      sellerId: z.uuid(),
      name: z.string(),
      orders: count,
      sold: moneySchema,
      paid: moneySchema,
    }),
  ),
});

export type Sales = z.infer<typeof salesSchema>;

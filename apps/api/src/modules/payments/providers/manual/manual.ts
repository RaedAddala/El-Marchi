import * as z from 'zod';
import { optional, withDefault } from '../../../../platform/config/env.schema.js';
import { defineAdapter, type OfflineProvider } from '../../payment-provider.js';

const DAY_MS = 24 * 60 * 60_000;

const cashOnDelivery: OfflineProvider = {
  kind: 'offline',
  id: 'cash_on_delivery',
  supports: () => true,
  terms: () => ({ status: 'to_collect', instructions: null, payBy: null }),
};

const bankTransfer = (instructions: string, days: number): OfflineProvider => ({
  kind: 'offline',
  id: 'bank_transfer',
  supports: () => true,
  terms: (now) => ({
    status: 'unpaid',
    instructions,
    payBy: new Date(now.getTime() + days * DAY_MS),
  }),
});

export const manual = defineAdapter({
  configSchema: z.object({
    BANK_TRANSFER_DETAILS: optional(z.string().trim().min(1)),
    BANK_TRANSFER_DAYS: withDefault(z.coerce.number().positive().max(60), 7),
  }),
  create: ({ BANK_TRANSFER_DETAILS: details, BANK_TRANSFER_DAYS: days }) => [
    cashOnDelivery,
    ...(details === undefined ? [] : [bankTransfer(details, days)]),
  ],
});

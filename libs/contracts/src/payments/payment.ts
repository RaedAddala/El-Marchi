import * as z from 'zod/mini';
import { MAX_AMOUNT, moneySchema } from '../common/money.js';
import { pageQuerySchema } from '../common/pagination.js';

/** `by_hand`: somebody sends the money, then says so. */
export const REFUND_STATUSES = ['pending', 'by_hand', 'done'] as const;

const refundStatusSchema = z.enum(REFUND_STATUSES);

export type RefundStatus = z.infer<typeof refundStatusSchema>;

/** `late`: the money came after the order had been given up. */
export const REFUND_REASONS = ['cancelled', 'late', 'staff'] as const;

export const refundReasonSchema = z.enum(REFUND_REASONS);

export type RefundReason = z.infer<typeof refundReasonSchema>;

export const refundSchema = z.object({
  id: z.uuid(),
  orderNumber: z.string(),
  paymentMethod: z.string(),
  amount: moneySchema,
  reason: refundReasonSchema,
  status: refundStatusSchema,
  createdAt: z.iso.datetime(),
});

export type Refund = z.infer<typeof refundSchema>;

export const createRefundSchema = z.object({
  amount: z.int().check(z.minimum(1), z.maximum(MAX_AMOUNT)),
});

export type CreateRefund = z.infer<typeof createRefundSchema>;

export const listRefundsQuerySchema = z.extend(pageQuerySchema, {
  status: z.optional(refundStatusSchema),
  orderId: z.optional(z.uuid()),
});

export type ListRefundsQuery = z.infer<typeof listRefundsQuerySchema>;

export const paymentPageSchema = z.object({ url: z.url() });

export type PaymentPage = z.infer<typeof paymentPageSchema>;

export const PAYMENT_PROBLEM_CODES = {
  providerUnavailable: 'payment_provider_unavailable',
  invalidWebhook: 'invalid_webhook',
  notPaid: 'not_paid',
  refundTooLarge: 'refund_too_large',
} as const;

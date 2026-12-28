export const PAYMENT_PROBLEM_CODES = {
  /** The provider did not answer, or refused. The order is there and can be paid later. */
  providerUnavailable: 'payment_provider_unavailable',
  invalidWebhook: 'invalid_webhook',
  notPaid: 'not_paid',
  refundTooLarge: 'refund_too_large',
  invalidTransition: 'invalid_transition',
} as const;

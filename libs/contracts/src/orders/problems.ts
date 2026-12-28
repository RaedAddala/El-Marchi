export const ORDER_PROBLEM_CODES = {
  unknownRegion: 'unknown_region',
  tooManyAddresses: 'too_many_addresses',
  cartEmpty: 'cart_empty',
  /** Something in the cart is sold out, withdrawn, or there is less of it. */
  cartChanged: 'cart_changed',
  /** The sum is no longer the one that was shown. */
  totalChanged: 'total_changed',
  /** A shop in the cart does not send there, or has not said what it asks for it. */
  notDelivered: 'not_delivered',
  paymentUnavailable: 'payment_unavailable',
  awaitingPayment: 'awaiting_payment',
  invalidTransition: 'invalid_transition',
} as const;

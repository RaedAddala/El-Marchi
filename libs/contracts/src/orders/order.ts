import * as z from 'zod/mini';
import { productImageSchema } from '../catalog/image.js';
import { shopSchema } from '../catalog/product.js';
import { searchQuerySchema } from '../common/list.js';
import { MAX_AMOUNT, moneySchema } from '../common/money.js';
import { pageQuerySchema } from '../common/pagination.js';
import { slugSchema } from '../common/slug.js';
import type { Transition } from '../common/transitions.js';
import { addressSchema } from './address.js';
import { shippingZoneSchema } from './shipping.js';

/** `to_collect`: paid on delivery. */
export const PAYMENT_STATUSES = ['unpaid', 'to_collect', 'paid', 'refunded', 'cancelled'] as const;

const paymentStatusSchema = z.enum(PAYMENT_STATUSES);

export type PaymentStatus = z.infer<typeof paymentStatusSchema>;

export type PaymentAction = 'receive' | 'collect' | 'cancel' | 'refund';

export const PAYMENT_TRANSITIONS = [
  { from: 'unpaid', action: 'receive', to: 'paid' },
  { from: 'cancelled', action: 'receive', to: 'paid' },
  { from: 'to_collect', action: 'collect', to: 'paid' },
  { from: 'unpaid', action: 'cancel', to: 'cancelled' },
  { from: 'to_collect', action: 'cancel', to: 'cancelled' },
  { from: 'paid', action: 'refund', to: 'refunded' },
] as const satisfies readonly Transition<PaymentStatus, PaymentAction>[];

export const SELLER_ORDER_STATUSES = [
  'pending',
  'confirmed',
  'shipped',
  'delivered',
  'cancelled',
] as const;

export type SellerOrderStatus = (typeof SELLER_ORDER_STATUSES)[number];

export const SELLER_ORDER_STATES = ['awaiting_payment', ...SELLER_ORDER_STATUSES] as const;

export const sellerOrderStateSchema = z.enum(SELLER_ORDER_STATES);

export type SellerOrderState = z.infer<typeof sellerOrderStateSchema>;

export type SellerOrderAction = 'confirm' | 'ship' | 'deliver' | 'cancel';

export const SELLER_ORDER_TRANSITIONS = [
  { from: 'pending', action: 'confirm', to: 'confirmed' },
  { from: 'confirmed', action: 'ship', to: 'shipped' },
  { from: 'shipped', action: 'deliver', to: 'delivered' },
  { from: 'pending', action: 'cancel', to: 'cancelled' },
  { from: 'confirmed', action: 'cancel', to: 'cancelled' },
] as const satisfies readonly Transition<SellerOrderStatus, SellerOrderAction>[];

const quotedItemSchema = z.object({
  productId: z.uuid(),
  name: z.string(),
  locale: z.string(),
  quantity: z.int(),
  total: moneySchema,
});

const soldItemSchema = z.extend(quotedItemSchema, { price: moneySchema });

const itemSchema = z.extend(soldItemSchema, {
  slug: slugSchema,
  image: z.nullable(productImageSchema),
});

const parcelSummarySchema = z.object({
  id: z.uuid(),
  shop: z.pick(shopSchema, { name: true }),
  state: sellerOrderStateSchema,
  total: moneySchema,
});

const deliverySchema = z.omit(addressSchema, { id: true });

export type Delivery = z.infer<typeof deliverySchema>;

export const orderSchema = z.object({
  id: z.uuid(),
  number: z.string(),
  paymentStatus: paymentStatusSchema,
  paymentMethod: z.string(),
  delivery: z.nullable(deliverySchema),
  createdAt: z.iso.datetime(),
  paymentInstructions: z.nullable(z.string()),
  payBy: z.nullable(z.iso.datetime()),
  canBePaid: z.boolean(),
  parcels: z.array(
    z.extend(z.omit(parcelSummarySchema, { total: true }), {
      items: z.array(itemSchema),
      shipping: moneySchema,
    }),
  ),
  total: moneySchema,
  tax: z.nullable(moneySchema),
  cancelled: moneySchema,
  refunded: moneySchema,
  canBeCancelled: z.boolean(),
});

export type Order = z.infer<typeof orderSchema>;

export const orderSummarySchema = z.extend(
  z.pick(orderSchema, { id: true, number: true, createdAt: true, total: true }),
  {
    parcels: z.array(
      z.extend(z.omit(parcelSummarySchema, { total: true }), {
        items: z.array(z.pick(itemSchema, { productId: true, name: true, image: true })),
      }),
    ),
  },
);

export type OrderSummary = z.infer<typeof orderSummarySchema>;

export const placedOrderSchema = z.pick(orderSchema, { id: true, canBePaid: true });

export type PlacedOrder = z.infer<typeof placedOrderSchema>;

export const managedOrderSchema = z.extend(
  z.pick(orderSchema, { id: true, paymentStatus: true, total: true, refunded: true }),
  { canConfirmPayment: z.boolean(), parcels: z.array(parcelSummarySchema) },
);

export type ManagedOrder = z.infer<typeof managedOrderSchema>;

export const sellerOrderSummarySchema = z.extend(parcelSummarySchema, {
  number: z.string(),
  paymentStatus: paymentStatusSchema,
  createdAt: z.iso.datetime(),
});

export type SellerOrderSummary = z.infer<typeof sellerOrderSummarySchema>;

export const sellerOrderSchema = z.extend(sellerOrderSummarySchema, {
  orderId: z.uuid(),
  paymentMethod: z.string(),
  delivery: z.nullable(deliverySchema),
  items: z.array(soldItemSchema),
  shipping: moneySchema,
});

export type SellerOrder = z.infer<typeof sellerOrderSchema>;

export const listSellerOrdersQuerySchema = z.extend(
  z.extend(pageQuerySchema, searchQuerySchema.shape),
  { state: z.optional(sellerOrderStateSchema) },
);

export type ListSellerOrdersQuery = z.infer<typeof listSellerOrdersQuerySchema>;

export const quoteSchema = z.object({
  parcels: z.array(
    z.object({
      shop: z.pick(shopSchema, { name: true }),
      items: z.array(quotedItemSchema),
      zone: z.nullable(shippingZoneSchema),
      shipping: z.nullable(moneySchema),
    }),
  ),
  total: moneySchema,
  tax: z.nullable(moneySchema),
  problem: z.nullable(z.string()),
  paymentMethods: z.array(z.string()),
});

export type Quote = z.infer<typeof quoteSchema>;

export const quoteQuerySchema = z.object({ addressId: z.uuid() });

export type QuoteQuery = z.infer<typeof quoteQuerySchema>;

export const placeOrderSchema = z.object({
  addressId: z.uuid(),
  paymentMethod: z.string().check(z.minLength(1), z.maxLength(40)),
  /** The sum the customer agreed to. Another one is not charged. */
  total: z.int().check(z.minimum(0), z.maximum(MAX_AMOUNT)),
});

export type PlaceOrder = z.infer<typeof placeOrderSchema>;

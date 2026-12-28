import * as z from 'zod/mini';
import { productImageSchema } from '../catalog/image.js';
import { listQuerySchema, searchQuerySchema } from '../common/list.js';
import { MAX_AMOUNT, moneySchema } from '../common/money.js';
import { slugSchema } from '../common/slug.js';
import type { Transition } from '../common/transitions.js';
import { addressSchema } from './address.js';
import { shippingZoneSchema } from './shipping.js';

/** `to_collect`: the money changes hands with the parcels. */
export const PAYMENT_STATUSES = ['unpaid', 'to_collect', 'paid', 'refunded', 'cancelled'] as const;

const paymentStatusSchema = z.enum(PAYMENT_STATUSES);

export type PaymentStatus = z.infer<typeof paymentStatusSchema>;

export type PaymentAction = 'receive' | 'collect' | 'cancel' | 'refund';

export const PAYMENT_TRANSITIONS = [
  { from: 'unpaid', action: 'receive', to: 'paid' },
  // Too late: it is given back.
  { from: 'cancelled', action: 'receive', to: 'paid' },
  { from: 'to_collect', action: 'collect', to: 'paid' },
  { from: 'unpaid', action: 'cancel', to: 'cancelled' },
  { from: 'to_collect', action: 'cancel', to: 'cancelled' },
  { from: 'paid', action: 'refund', to: 'refunded' },
] as const satisfies readonly Transition<PaymentStatus, PaymentAction>[];

/** Of the part of an order that one shop sends. */
export const SELLER_ORDER_STATUSES = [
  'pending',
  'confirmed',
  'shipped',
  'delivered',
  'cancelled',
] as const;

const sellerOrderStatusSchema = z.enum(SELLER_ORDER_STATUSES);

export type SellerOrderStatus = z.infer<typeof sellerOrderStatusSchema>;

export type SellerOrderAction = 'confirm' | 'ship' | 'deliver' | 'cancel';

/** What is on its way can no longer be cancelled. */
export const SELLER_ORDER_TRANSITIONS = [
  { from: 'pending', action: 'confirm', to: 'confirmed' },
  { from: 'confirmed', action: 'ship', to: 'shipped' },
  { from: 'shipped', action: 'deliver', to: 'delivered' },
  { from: 'pending', action: 'cancel', to: 'cancelled' },
  { from: 'confirmed', action: 'cancel', to: 'cancelled' },
] as const satisfies readonly Transition<SellerOrderStatus, SellerOrderAction>[];

const itemSchema = z.object({
  productId: z.uuid(),
  slug: slugSchema,
  name: z.string(),
  /** Of the name. */
  locale: z.string(),
  image: z.nullable(productImageSchema),
  price: moneySchema,
  quantity: z.int(),
  total: moneySchema,
});

export type OrderItem = z.infer<typeof itemSchema>;

const shopSchema = z.object({ slug: slugSchema, name: z.string() });

/** Names and amounts are those of the moment the order was placed. */
const parcelSchema = z.object({
  id: z.uuid(),
  shop: shopSchema,
  status: sellerOrderStatusSchema,
  items: z.array(itemSchema),
  shipping: moneySchema,
  total: moneySchema,
});

export type Parcel = z.infer<typeof parcelSchema>;

export const deliverySchema = z.omit(addressSchema, { id: true, createdAt: true, updatedAt: true });

export type Delivery = z.infer<typeof deliverySchema>;

const shared = {
  /** What people say on the phone. */
  number: z.string(),
  paymentStatus: paymentStatusSchema,
  paymentMethod: z.string(),
  /** `null` once the account is gone and nobody has to keep it any longer. */
  delivery: z.nullable(deliverySchema),
  createdAt: z.iso.datetime(),
};

export const orderSchema = z.object({
  id: z.uuid(),
  ...shared,
  /** Where to send the money, for an order that is not paid yet. */
  paymentInstructions: z.nullable(z.string()),
  payBy: z.nullable(z.iso.datetime()),
  /** Online, now: `POST /me/orders/{id}/pay`. */
  canBePaid: z.boolean(),
  parcels: z.array(parcelSchema),
  subtotal: moneySchema,
  shipping: moneySchema,
  total: moneySchema,
  /** The tax within `total`, for a store that shows it. */
  tax: z.nullable(moneySchema),
  /** The share of `total` that is not to be paid, or to be given back. */
  cancelled: moneySchema,
  /** What was given back already. */
  refunded: moneySchema,
  canBeCancelled: z.boolean(),
});

export type Order = z.infer<typeof orderSchema>;

/** What a shop sees of it: its own part, and where that goes. */
export const sellerOrderSchema = z.extend(parcelSchema, { orderId: z.uuid(), ...shared });

export type SellerOrder = z.infer<typeof sellerOrderSchema>;

/** `pending` is what a shop can begin with; until it is paid, it is `awaiting_payment`. */
export const SELLER_ORDER_STATES = ['awaiting_payment', ...SELLER_ORDER_STATUSES] as const;

export const sellerOrderStateSchema = z.enum(SELLER_ORDER_STATES);

export type SellerOrderState = z.infer<typeof sellerOrderStateSchema>;

/** `q` is a part of the number. */
export const listSellerOrdersQuerySchema = z.extend(
  z.extend(listQuerySchema(['created_at'], 'desc'), searchQuerySchema.shape),
  { state: z.optional(sellerOrderStateSchema) },
);

export type ListSellerOrdersQuery = z.infer<typeof listSellerOrdersQuerySchema>;

/** What the cart costs, sent to one address. */
export const quoteSchema = z.object({
  parcels: z.array(
    z.object({
      shop: shopSchema,
      items: z.array(itemSchema),
      zone: z.nullable(shippingZoneSchema),
      /** `null`: this shop does not send there. */
      shipping: z.nullable(moneySchema),
    }),
  ),
  subtotal: moneySchema,
  shipping: moneySchema,
  total: moneySchema,
  tax: z.nullable(moneySchema),
  /** The code of what stands in the way of ordering it. */
  problem: z.nullable(z.string()),
  paymentMethods: z.array(z.string()),
});

export type Quote = z.infer<typeof quoteSchema>;

export const quoteQuerySchema = z.object({ addressId: z.uuid() });

export type QuoteQuery = z.infer<typeof quoteQuerySchema>;

export const placeOrderSchema = z.object({
  addressId: z.uuid(),
  paymentMethod: z.string().check(z.minLength(1), z.maxLength(40)),
  /** The sum the customer saw and agreed to. Another one is not charged. */
  total: z.int().check(z.minimum(0), z.maximum(MAX_AMOUNT)),
});

export type PlaceOrder = z.infer<typeof placeOrderSchema>;

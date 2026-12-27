import * as z from 'zod/mini';
import { productSummarySchema } from '../catalog/product.js';
import { moneySchema } from '../common/money.js';

export const MAX_LINE_QUANTITY = 99;
export const MAX_CART_LINES = 100;

export const cartLineSchema = z.object({
  product: z.extend(productSummarySchema, { stock: z.int() }),
  quantity: z.int(),
  /** False when it is sold out or no longer sold. Such a line does not count. */
  isAvailable: z.boolean(),
  /** What it cost when it was put in, when that has changed since. */
  previousPrice: z.nullable(moneySchema),
  total: moneySchema,
});

export type CartLine = z.infer<typeof cartLineSchema>;

export const cartSchema = z.object({
  lines: z.array(cartLineSchema),
  count: z.int(),
  total: moneySchema,
  /** Somebody who has signed in still has what they gathered before: `POST /cart/merge`. */
  hasGuestCart: z.boolean(),
});

export type Cart = z.infer<typeof cartSchema>;

const quantitySchema = z.int().check(z.minimum(1), z.maximum(MAX_LINE_QUANTITY));

export const addToCartSchema = z.object({ productId: z.uuid(), quantity: quantitySchema });

export type AddToCart = z.infer<typeof addToCartSchema>;

export const setQuantitySchema = z.object({ quantity: quantitySchema });

export type SetQuantity = z.infer<typeof setQuantitySchema>;

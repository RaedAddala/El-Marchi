import * as z from 'zod/mini';
import { productSummarySchema, shopSchema } from '../catalog/product.js';
import { moneySchema } from '../common/money.js';

export const MAX_LINE_QUANTITY = 99;
export const MAX_CART_LINES = 100;

const cartLineSchema = z.object({
  product: z.extend(z.omit(productSummarySchema, { inStock: true }), {
    seller: shopSchema,
    stock: z.int(),
  }),
  quantity: z.int(),
  isAvailable: z.boolean(),
  previousPrice: z.nullable(moneySchema),
  total: moneySchema,
});

export type CartLine = z.infer<typeof cartLineSchema>;

export const cartSchema = z.object({
  lines: z.array(cartLineSchema),
  total: moneySchema,
  hasGuestCart: z.boolean(),
});

export type Cart = z.infer<typeof cartSchema>;

const quantitySchema = z.int().check(z.minimum(1), z.maximum(MAX_LINE_QUANTITY));

export const addToCartSchema = z.object({ productId: z.uuid(), quantity: quantitySchema });

export type AddToCart = z.infer<typeof addToCartSchema>;

export const setQuantitySchema = z.object({ quantity: quantitySchema });

export type SetQuantity = z.infer<typeof setQuantitySchema>;

export const CART_PROBLEM_CODES = {
  notOnSale: 'not_on_sale',
  notEnoughStock: 'not_enough_stock',
  cartFull: 'cart_full',
} as const;

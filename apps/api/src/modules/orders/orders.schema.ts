import { PAYMENT_STATUSES, SELLER_ORDER_STATUSES, type Delivery } from '@el-marchi/contracts';
import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  primaryKey,
  snakeCase,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { products, sellers } from '../catalog/catalog.schema.js';
import { userId } from '../identity/identity.schema.js';

const id = () =>
  uuid()
    .primaryKey()
    .default(sql`uuidv7()`);
const moment = () => timestamp({ withTimezone: true }).notNull().defaultNow();

export const addresses = snakeCase.table(
  'addresses',
  {
    id: id(),
    userId: uuid().notNull().references(userId, { onDelete: 'cascade' }),
    name: text().notNull(),
    phone: text().notNull(),
    line1: text().notNull(),
    line2: text(),
    city: text().notNull(),
    region: text(),
    postalCode: text(),
    createdAt: moment(),
    updatedAt: moment(),
  },
  (table) => [index('addresses_user_id').on(table.userId)],
);

export const orders = snakeCase.table(
  'orders',
  {
    id: id(),
    number: text().notNull().unique(),
    /** Null once the account is gone: the books keep the order. */
    userId: uuid().references(userId, { onDelete: 'set null' }),
    locale: text().notNull(),
    paymentStatus: text({ enum: PAYMENT_STATUSES }).notNull(),
    paymentMethod: text().notNull(),
    paymentInstructions: text(),
    payBy: timestamp({ withTimezone: true }),
    /** A copy: the address may change or go. */
    delivery: jsonb().$type<Delivery>(),
    currency: text().notNull(),
    subtotalMinor: integer().notNull(),
    shippingMinor: integer().notNull(),
    totalMinor: integer().notNull(),
    taxMinor: integer(),
    refundedMinor: integer().notNull().default(0),
    idempotencyKey: text().notNull(),
    createdAt: moment(),
    updatedAt: moment(),
  },
  (table) => [
    unique('orders_placed_once').on(table.userId, table.idempotencyKey),
    check(
      'orders_payment_status_known',
      sql`${table.paymentStatus} in ('unpaid', 'to_collect', 'paid', 'refunded', 'cancelled')`,
    ),
    check(
      'orders_total_adds_up',
      sql`${table.totalMinor} = ${table.subtotalMinor} + ${table.shippingMinor}`,
    ),
    check(
      'orders_refunded_within_total',
      sql`${table.refundedMinor} between 0 and ${table.totalMinor}`,
    ),
    index('orders_of_user').on(table.userId, table.createdAt, table.id),
    index('orders_pay_by')
      .on(table.payBy)
      .where(sql`payment_status = 'unpaid'`),
  ],
);

export const sellerOrders = snakeCase.table(
  'seller_orders',
  {
    id: id(),
    orderId: uuid()
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    sellerId: uuid()
      .notNull()
      .references(() => sellers.id, { onDelete: 'restrict' }),
    shopName: text().notNull(),
    status: text({ enum: SELLER_ORDER_STATUSES }).notNull().default('pending'),
    subtotalMinor: integer().notNull(),
    shippingMinor: integer().notNull(),
    createdAt: moment(),
    updatedAt: moment(),
  },
  (table) => [
    unique('seller_orders_one_per_shop').on(table.orderId, table.sellerId),
    check(
      'seller_orders_status_known',
      sql`${table.status} in ('pending', 'confirmed', 'shipped', 'delivered', 'cancelled')`,
    ),
    index('seller_orders_of_shop').on(table.sellerId, table.createdAt, table.id),
    index('seller_orders_created_at').on(table.createdAt, table.id),
  ],
);

export const orderItems = snakeCase.table(
  'order_items',
  {
    sellerOrderId: uuid()
      .notNull()
      .references(() => sellerOrders.id, { onDelete: 'cascade' }),
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    name: text().notNull(),
    locale: text().notNull(),
    priceMinor: integer().notNull(),
    quantity: integer().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.sellerOrderId, table.productId] }),
    check('order_items_quantity_positive', sql`${table.quantity} > 0`),
    index('order_items_product_id').on(table.productId),
  ],
);

/** Why there are fewer or more of a product than its shop entered. */
export const stockMovements = snakeCase.table(
  'stock_movements',
  {
    id: id(),
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    sellerOrderId: uuid()
      .notNull()
      .references(() => sellerOrders.id, { onDelete: 'cascade' }),
    /** Negative for what was sold, positive for what came back. */
    change: integer().notNull(),
    createdAt: moment(),
  },
  (table) => [
    index('stock_movements_product_id').on(table.productId, table.createdAt),
    index('stock_movements_seller_order_id').on(table.sellerOrderId),
  ],
);

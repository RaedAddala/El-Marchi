import { REFUND_REASONS, REFUND_STATUSES } from '@el-marchi/contracts';
import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  snakeCase,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { orders } from '../orders/orders.schema.js';

const moment = () => timestamp({ withTimezone: true }).notNull().defaultNow();

/** One for an order: a card that is refused is tried again on the same page. */
export const payments = snakeCase.table(
  'payments',
  {
    orderId: uuid()
      .primaryKey()
      .references(() => orders.id, { onDelete: 'cascade' }),
    provider: text().notNull(),
    ref: text().notNull(),
    url: text().notNull(),
    amountMinor: integer().notNull(),
    currency: text().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    paidAt: timestamp({ withTimezone: true }),
    createdAt: moment(),
  },
  (table) => [
    unique('payments_ref').on(table.provider, table.ref),
    index('payments_open')
      .on(table.expiresAt)
      .where(sql`paid_at is null`),
  ],
);

export const refunds = snakeCase.table(
  'refunds',
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    orderId: uuid()
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    amountMinor: integer().notNull(),
    reason: text({ enum: REFUND_REASONS }).notNull(),
    status: text({ enum: REFUND_STATUSES }).notNull(),
    /** What it was opened for: the same cause never opens two. */
    key: text().notNull().unique(),
    createdAt: moment(),
    updatedAt: moment(),
  },
  (table) => [
    check('refunds_amount_positive', sql`${table.amountMinor} > 0`),
    check('refunds_reason_known', sql`${table.reason} in ('cancelled', 'late', 'staff')`),
    check('refunds_status_known', sql`${table.status} in ('pending', 'by_hand', 'done')`),
    index('refunds_order_id').on(table.orderId),
    index('refunds_status').on(table.status, table.createdAt, table.id),
  ],
);

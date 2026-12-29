import type { SalesQuery } from '@el-marchi/contracts';
import { and, count, desc, eq, max, ne, sql } from 'drizzle-orm';
import type { Database } from '../../platform/db/database.js';
import { isOf, partState } from './orders.queries.js';
import { orders, sellerOrders } from './orders.schema.js';

export async function countStates(tx: Database, sellerId: string | undefined) {
  return tx
    .select({ state: partState, count: count() })
    .from(sellerOrders)
    .innerJoin(orders, eq(orders.id, sellerOrders.orderId))
    .where(isOf(sellerId))
    .groupBy(partState);
}

interface Period extends SalesQuery {
  readonly sellerId: string | undefined;
  readonly currency: string;
  readonly timeZone: string;
}

const sum = sql`sum(${sellerOrders.subtotalMinor} + ${sellerOrders.shippingMinor})`;
const sold = sql<number>`coalesce(${sum}, 0)::float8`;
const orderCount = sql<number>`count(distinct ${sellerOrders.orderId})::integer`;

/** Bounds instead of the day of each row, so that the index is used. */
const within = ({ from, to, sellerId, currency, timeZone }: Period) =>
  and(
    isOf(sellerId),
    ne(sellerOrders.status, 'cancelled'),
    eq(orders.currency, currency),
    sql`${sellerOrders.createdAt} >= ${from}::date::timestamp at time zone ${timeZone}`,
    sql`${sellerOrders.createdAt} < (${to}::date + 1)::timestamp at time zone ${timeZone}`,
  );

export async function sumDays(tx: Database, period: Period) {
  const day = sql<string>`to_char(${sellerOrders.createdAt} at time zone ${period.timeZone}, 'YYYY-MM-DD')`;
  return tx
    .select({ day: day.as('day'), orders: orderCount, sold })
    .from(sellerOrders)
    .innerJoin(orders, eq(orders.id, sellerOrders.orderId))
    .where(within(period))
    .groupBy(sql`day`);
}

export async function sumShops(tx: Database, period: Period) {
  const paid = sql<number>`coalesce(${sum} filter (where ${orders.paymentStatus} = 'paid'), 0)::float8`;
  return tx
    .select({
      sellerId: sellerOrders.sellerId,
      name: max(sellerOrders.shopName),
      orders: orderCount,
      sold,
      paid,
    })
    .from(sellerOrders)
    .innerJoin(orders, eq(orders.id, sellerOrders.orderId))
    .where(within(period))
    .groupBy(sellerOrders.sellerId)
    .orderBy(desc(sold));
}

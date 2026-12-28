import type {
  ListSellerOrdersQuery,
  PageQuery,
  PaymentStatus,
  SellerOrderState,
  SellerOrderStatus,
} from '@el-marchi/contracts';
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, not, type SQL } from 'drizzle-orm';
import type { Database } from '../../platform/db/database.js';
import { containsText, pageWindow, sortOrder } from '../../platform/db/listing.js';
import { orderItems, orders, sellerOrders, stockMovements } from './orders.schema.js';

export type OrderRow = typeof orders.$inferSelect;
export type OrderItemRow = typeof orderItems.$inferSelect;
export type NewOrder = typeof orders.$inferInsert;
export type NewSellerOrder = typeof sellerOrders.$inferInsert;
export type SellerOrderRow = typeof sellerOrders.$inferSelect;

export async function insertOrder(tx: Database, order: NewOrder): Promise<OrderRow> {
  const [row] = await tx.insert(orders).values(order).returning();
  if (!row) throw new Error('The order was not stored');
  return row;
}

export async function insertSellerOrder(tx: Database, part: NewSellerOrder): Promise<string> {
  const [row] = await tx.insert(sellerOrders).values(part).returning({ id: sellerOrders.id });
  if (!row) throw new Error('The part of the order was not stored');
  return row.id;
}

export async function insertItems(tx: Database, items: readonly OrderItemRow[]): Promise<void> {
  await tx.insert(orderItems).values([...items]);
}

export async function insertMovements(
  tx: Database,
  movements: readonly (typeof stockMovements.$inferInsert)[],
): Promise<void> {
  await tx.insert(stockMovements).values([...movements]);
}

export async function findOrder(tx: Database, id: string): Promise<OrderRow | undefined> {
  const [row] = await tx.select().from(orders).where(eq(orders.id, id));
  return row;
}

export async function findOrderOf(
  tx: Database,
  userId: string,
  key: { readonly id: string } | { readonly idempotencyKey: string },
): Promise<OrderRow | undefined> {
  const isIt = 'id' in key ? eq(orders.id, key.id) : eq(orders.idempotencyKey, key.idempotencyKey);
  const [row] = await tx
    .select()
    .from(orders)
    .where(and(eq(orders.userId, userId), isIt));
  return row;
}

/** Whatever happens to one order happens one after the other. */
export async function holdOrder(tx: Database, id: string): Promise<OrderRow | undefined> {
  const [row] = await tx.select().from(orders).where(eq(orders.id, id)).for('update');
  return row;
}

export async function selectOrdersOf(tx: Database, userId: string, query: PageQuery) {
  const { limit, offset } = pageWindow(query);
  const own = eq(orders.userId, userId);
  const [rows, total] = await Promise.all([
    tx
      .select()
      .from(orders)
      .where(own)
      .orderBy(desc(orders.createdAt), desc(orders.id))
      .limit(limit)
      .offset(offset),
    tx.$count(orders, own),
  ]);
  return { rows, total };
}

export async function selectParts(
  tx: Database,
  orderIds: readonly string[],
): Promise<SellerOrderRow[]> {
  if (orderIds.length === 0) return [];
  return tx
    .select()
    .from(sellerOrders)
    .where(inArray(sellerOrders.orderId, [...orderIds]))
    .orderBy(asc(sellerOrders.shopName), asc(sellerOrders.id));
}

export async function selectItems(
  tx: Database,
  partIds: readonly string[],
): Promise<OrderItemRow[]> {
  if (partIds.length === 0) return [];
  return tx
    .select()
    .from(orderItems)
    .where(inArray(orderItems.sellerOrderId, [...partIds]))
    .orderBy(asc(orderItems.name), asc(orderItems.productId));
}

/** Without `sellerId`, of every shop. */
export const isOf = (sellerId: string | undefined) =>
  sellerId === undefined ? undefined : eq(sellerOrders.sellerId, sellerId);

const ordersWhere = (tx: Database, condition: SQL | undefined) =>
  inArray(sellerOrders.orderId, tx.select({ id: orders.id }).from(orders).where(condition));

function isIn(tx: Database, state: SellerOrderState | undefined): SQL | undefined {
  if (state === undefined) return undefined;
  const isUnpaid = eq(orders.paymentStatus, 'unpaid');
  if (state === 'awaiting_payment') {
    return and(eq(sellerOrders.status, 'pending'), ordersWhere(tx, isUnpaid));
  }
  const hasStatus = eq(sellerOrders.status, state);
  return state === 'pending' ? and(hasStatus, ordersWhere(tx, not(isUnpaid))) : hasStatus;
}

export async function selectManagedParts(
  tx: Database,
  query: ListSellerOrdersQuery,
  sellerId: string | undefined,
) {
  const wanted = and(
    isOf(sellerId),
    isIn(tx, query.state),
    query.q === undefined ? undefined : ordersWhere(tx, containsText(query.q, [orders.number])),
  );
  const { limit, offset } = pageWindow(query);
  const columns = { created_at: sellerOrders.createdAt };
  const [rows, total] = await Promise.all([
    tx
      .select()
      .from(sellerOrders)
      .where(wanted)
      .orderBy(...sortOrder(query, columns, sellerOrders.id))
      .limit(limit)
      .offset(offset),
    tx.$count(sellerOrders, wanted),
  ]);
  return { rows, total };
}

export async function findManagedPart(
  tx: Database,
  id: string,
  sellerId: string | undefined,
): Promise<SellerOrderRow | undefined> {
  const [row] = await tx
    .select()
    .from(sellerOrders)
    .where(and(eq(sellerOrders.id, id), isOf(sellerId)));
  return row;
}

export async function selectOrders(tx: Database, ids: readonly string[]): Promise<OrderRow[]> {
  if (ids.length === 0) return [];
  return tx
    .select()
    .from(orders)
    .where(inArray(orders.id, [...ids]));
}

export async function movePart(
  tx: Database,
  id: string,
  from: SellerOrderStatus,
  to: SellerOrderStatus,
): Promise<boolean> {
  const { rowCount } = await tx
    .update(sellerOrders)
    .set({ status: to, updatedAt: new Date() })
    .where(and(eq(sellerOrders.id, id), eq(sellerOrders.status, from)));
  return rowCount === 1;
}

export async function movePayment(
  tx: Database,
  id: string,
  from: PaymentStatus,
  to: PaymentStatus,
): Promise<boolean> {
  const { rowCount } = await tx
    .update(orders)
    .set({ paymentStatus: to, updatedAt: new Date() })
    .where(and(eq(orders.id, id), eq(orders.paymentStatus, from)));
  return rowCount === 1;
}

export async function setPayBy(tx: Database, id: string, payBy: Date): Promise<void> {
  await tx.update(orders).set({ payBy }).where(eq(orders.id, id));
}

export async function setRefunded(tx: Database, id: string, refundedMinor: number): Promise<void> {
  await tx.update(orders).set({ refundedMinor, updatedAt: new Date() }).where(eq(orders.id, id));
}

export async function selectOverdue(tx: Database, before: Date): Promise<string[]> {
  const rows = await tx
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.paymentStatus, 'unpaid'), lt(orders.payBy, before)));
  return rows.map(({ id }) => id);
}

export async function forgetDeliveries(tx: Database, before: Date): Promise<void> {
  await tx
    .update(orders)
    .set({ delivery: null })
    .where(and(isNull(orders.userId), isNotNull(orders.delivery), lt(orders.createdAt, before)));
}

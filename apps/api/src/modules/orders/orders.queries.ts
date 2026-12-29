import type {
  ListSellerOrdersQuery,
  PageQuery,
  PaymentStatus,
  SellerOrderState,
  SellerOrderStatus,
} from '@el-marchi/contracts';
import { and, asc, desc, eq, getColumns, inArray, isNotNull, isNull, lt, sql } from 'drizzle-orm';
import { only, type Fields } from '../../platform/db/columns.js';
import { stored, type Database } from '../../platform/db/database.js';
import { containsText, pageOf } from '../../platform/db/listing.js';
import { orderItems, orders, sellerOrders } from './orders.schema.js';

export type OrderRow = typeof orders.$inferSelect;
export type OrderItemRow = typeof orderItems.$inferSelect;
export type SellerOrderRow = typeof sellerOrders.$inferSelect;

const columns = getColumns(orders);
const partColumns = getColumns(sellerOrders);
const itemColumns = getColumns(orderItems);

export type OrderFields = Fields<typeof columns>;

export async function insertOrder(
  tx: Database,
  order: typeof orders.$inferInsert,
): Promise<string> {
  return stored(await tx.insert(orders).values(order).returning({ id: orders.id })).id;
}

export async function insertSellerOrders(
  tx: Database,
  parts: readonly (typeof sellerOrders.$inferInsert)[],
) {
  return tx
    .insert(sellerOrders)
    .values([...parts])
    .returning(only(partColumns, ['id', 'sellerId']));
}

export async function insertItems(tx: Database, items: readonly OrderItemRow[]): Promise<void> {
  await tx.insert(orderItems).values([...items]);
}

export async function findOrder<Named extends OrderFields>(
  tx: Database,
  { id, userId, hold }: { readonly id: string; readonly userId?: string; readonly hold?: boolean },
  ...names: Named
) {
  const query = tx
    .select(only(columns, names))
    .from(orders)
    .where(and(eq(orders.id, id), userId === undefined ? undefined : eq(orders.userId, userId)));
  const [row] = await (hold ? query.for('update') : query);
  return row;
}

export async function findPlaced(
  tx: Database,
  userId: string,
  idempotencyKey: string,
): Promise<string | undefined> {
  const [row] = await tx
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.userId, userId), eq(orders.idempotencyKey, idempotencyKey)));
  return row?.id;
}

export async function selectOrdersOf<Named extends OrderFields>(
  tx: Database,
  userId: string,
  query: PageQuery,
  ...names: Named
) {
  const own = eq(orders.userId, userId);
  const newest = tx
    .select(only(columns, names))
    .from(orders)
    .where(own)
    .orderBy(desc(orders.createdAt), desc(orders.id));
  return pageOf(query, newest, tx.$count(orders, own));
}

export async function selectParts<Named extends Fields<typeof partColumns>>(
  tx: Database,
  orderIds: readonly string[],
  ...names: Named
) {
  return tx
    .select(only(partColumns, names))
    .from(sellerOrders)
    .where(inArray(sellerOrders.orderId, [...orderIds]))
    .orderBy(asc(sellerOrders.shopName), asc(sellerOrders.id));
}

export async function selectItems<Named extends Fields<typeof itemColumns>>(
  tx: Database,
  partIds: readonly string[],
  ...names: Named
) {
  return tx
    .select(only(itemColumns, names))
    .from(orderItems)
    .where(inArray(orderItems.sellerOrderId, [...partIds]))
    .orderBy(asc(orderItems.name), asc(orderItems.productId));
}

export const isOf = (sellerId: string | undefined) =>
  sellerId === undefined ? undefined : eq(sellerOrders.sellerId, sellerId);

export const partState = sql<SellerOrderState>`case
  when ${sellerOrders.status} = 'pending' and ${orders.paymentStatus} = 'unpaid' then 'awaiting_payment'
  else ${sellerOrders.status}
end`;

const managed = {
  ...only(partColumns, ['id', 'orderId', 'status', 'shopName', 'subtotalMinor', 'shippingMinor']),
  ...only(columns, [
    'number',
    'paymentStatus',
    'paymentMethod',
    'currency',
    'delivery',
    'createdAt',
  ]),
  state: partState,
};

export const LISTED_PART = [
  'id',
  'shopName',
  'state',
  'subtotalMinor',
  'shippingMinor',
  'number',
  'paymentStatus',
  'currency',
  'createdAt',
] as const;

export async function selectManagedParts(
  tx: Database,
  query: ListSellerOrdersQuery,
  sellerId: string | undefined,
) {
  const wanted = and(
    isOf(sellerId),
    query.state && eq(partState, query.state),
    containsText(query.q, [orders.number]),
  );
  const isItsOrder = eq(orders.id, sellerOrders.orderId);
  const newest = tx
    .select(only(managed, LISTED_PART))
    .from(sellerOrders)
    .innerJoin(orders, isItsOrder)
    .where(wanted)
    .orderBy(desc(sellerOrders.createdAt), desc(sellerOrders.id));
  const all = tx
    .select({ id: sellerOrders.id })
    .from(sellerOrders)
    .innerJoin(orders, isItsOrder)
    .where(wanted);
  return pageOf(query, newest, tx.$count(all.as('wanted')));
}

export async function findManagedPart<Named extends Fields<typeof managed>>(
  tx: Database,
  id: string,
  sellerId: string | undefined,
  ...names: Named
) {
  const [row] = await tx
    .select(only(managed, names))
    .from(sellerOrders)
    .innerJoin(orders, eq(orders.id, sellerOrders.orderId))
    .where(and(eq(sellerOrders.id, id), isOf(sellerId)));
  return row;
}

export async function selectOrders<Named extends OrderFields>(
  tx: Database,
  ids: readonly string[],
  ...names: Named
) {
  return tx
    .select(only(columns, names))
    .from(orders)
    .where(inArray(orders.id, [...ids]));
}

export async function cancelPending(tx: Database, orderId: string): Promise<string[]> {
  const cancelled = await tx
    .update(sellerOrders)
    .set({ status: 'cancelled', updatedAt: new Date() })
    .where(and(eq(sellerOrders.orderId, orderId), eq(sellerOrders.status, 'pending')))
    .returning({ id: sellerOrders.id });
  return cancelled.map(({ id }) => id);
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

export async function updateOrder(
  tx: Database,
  id: string,
  change: Partial<Pick<OrderRow, 'payBy' | 'refundedMinor'>>,
): Promise<void> {
  await tx
    .update(orders)
    .set({ ...change, updatedAt: new Date() })
    .where(eq(orders.id, id));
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

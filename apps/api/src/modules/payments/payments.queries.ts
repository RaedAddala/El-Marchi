import type { Created, ListRefundsQuery, RefundStatus } from '@el-marchi/contracts';
import { and, asc, desc, eq, getColumns, gt, isNull, sql } from 'drizzle-orm';
import { only, type Fields } from '../../platform/db/columns.js';
import { stored, type Database } from '../../platform/db/database.js';
import { pageOf } from '../../platform/db/listing.js';
import { payments, refunds } from './payments.schema.js';

const columns = getColumns(payments);
const refundColumns = getColumns(refunds);

const asked = only(columns, ['orderId', 'provider', 'ref', 'amountMinor', 'currency', 'paidAt']);

export type PaymentRow = Pick<typeof payments.$inferSelect, keyof typeof asked>;

export async function findPayment<Named extends Fields<typeof columns>>(
  tx: Database,
  orderId: string,
  ...names: Named
) {
  const [row] = await tx
    .select(only(columns, names))
    .from(payments)
    .where(eq(payments.orderId, orderId));
  return row;
}

export async function findPaymentByRef(
  tx: Database,
  provider: string,
  ref: string,
): Promise<PaymentRow | undefined> {
  const [row] = await tx
    .select(asked)
    .from(payments)
    .where(and(eq(payments.provider, provider), eq(payments.ref, ref)));
  return row;
}

export async function insertPayment(
  tx: Database,
  payment: typeof payments.$inferInsert,
): Promise<boolean> {
  const { rowCount } = await tx
    .insert(payments)
    .values(payment)
    .onConflictDoNothing({ target: payments.orderId });
  return rowCount === 1;
}

export async function markPaid(tx: Database, orderId: string): Promise<boolean> {
  const { rowCount } = await tx
    .update(payments)
    .set({ paidAt: new Date() })
    .where(and(eq(payments.orderId, orderId), isNull(payments.paidAt)));
  return rowCount === 1;
}

export async function selectOpenPayments(tx: Database, endedAfter: Date): Promise<PaymentRow[]> {
  return tx
    .select(asked)
    .from(payments)
    .where(and(isNull(payments.paidAt), gt(payments.expiresAt, endedAfter)))
    .orderBy(asc(payments.expiresAt));
}

export async function insertRefund(
  tx: Database,
  refund: typeof refunds.$inferInsert,
): Promise<Created> {
  return stored(await tx.insert(refunds).values(refund).returning({ id: refunds.id }));
}

export async function findRefund<Named extends Fields<typeof refundColumns>>(
  tx: Database,
  by: { readonly id: string } | { readonly key: string },
  ...names: Named
) {
  const [row] = await tx
    .select(only(refundColumns, names))
    .from(refunds)
    .where('id' in by ? eq(refunds.id, by.id) : eq(refunds.key, by.key));
  return row;
}

export async function sumRefunds(tx: Database, orderId: string): Promise<number> {
  const [row] = await tx
    .select({ sum: sql<number>`coalesce(sum(${refunds.amountMinor}), 0)::integer` })
    .from(refunds)
    .where(eq(refunds.orderId, orderId));
  return row?.sum ?? 0;
}

export async function finishRefund(tx: Database, id: string, from: RefundStatus) {
  const [row] = await tx
    .update(refunds)
    .set({ status: 'done', updatedAt: new Date() })
    .where(and(eq(refunds.id, id), eq(refunds.status, from)))
    .returning(only(refundColumns, ['orderId', 'amountMinor']));
  return row;
}

export async function selectRefunds(tx: Database, query: ListRefundsQuery) {
  const wanted = and(
    query.status === undefined ? undefined : eq(refunds.status, query.status),
    query.orderId === undefined ? undefined : eq(refunds.orderId, query.orderId),
  );
  const newest = tx
    .select(only(refundColumns, ['id', 'orderId', 'amountMinor', 'reason', 'status', 'createdAt']))
    .from(refunds)
    .where(wanted)
    .orderBy(desc(refunds.createdAt), desc(refunds.id));
  return pageOf(query, newest, tx.$count(refunds, wanted));
}

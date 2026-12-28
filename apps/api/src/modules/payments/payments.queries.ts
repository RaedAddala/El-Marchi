import type { ListRefundsQuery, RefundStatus } from '@el-marchi/contracts';
import { and, asc, eq, gt, isNull, sql } from 'drizzle-orm';
import type { Database } from '../../platform/db/database.js';
import { pageWindow, sortOrder } from '../../platform/db/listing.js';
import { payments, refunds } from './payments.schema.js';

export type PaymentRow = typeof payments.$inferSelect;
export type RefundRow = typeof refunds.$inferSelect;

export async function findPayment(tx: Database, orderId: string): Promise<PaymentRow | undefined> {
  const [row] = await tx.select().from(payments).where(eq(payments.orderId, orderId));
  return row;
}

export async function findPaymentByRef(
  tx: Database,
  provider: string,
  ref: string,
): Promise<PaymentRow | undefined> {
  const [row] = await tx
    .select()
    .from(payments)
    .where(and(eq(payments.provider, provider), eq(payments.ref, ref)));
  return row;
}

/** False when there was one already. */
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
    .select()
    .from(payments)
    .where(and(isNull(payments.paidAt), gt(payments.expiresAt, endedAfter)))
    .orderBy(asc(payments.expiresAt));
}

export async function insertRefund(
  tx: Database,
  refund: typeof refunds.$inferInsert,
): Promise<RefundRow> {
  const [row] = await tx.insert(refunds).values(refund).returning();
  if (!row) throw new Error('The refund was not stored');
  return row;
}

export async function findRefund(
  tx: Database,
  by: { readonly id: string } | { readonly key: string },
): Promise<RefundRow | undefined> {
  const [row] = await tx
    .select()
    .from(refunds)
    .where('id' in by ? eq(refunds.id, by.id) : eq(refunds.key, by.key));
  return row;
}

/** Also what is still on its way. */
export async function sumRefunds(tx: Database, orderId: string): Promise<number> {
  const [row] = await tx
    .select({ sum: sql<number>`coalesce(sum(${refunds.amountMinor}), 0)::integer` })
    .from(refunds)
    .where(eq(refunds.orderId, orderId));
  return row?.sum ?? 0;
}

export async function finishRefund(
  tx: Database,
  id: string,
  from: RefundStatus,
): Promise<RefundRow | undefined> {
  const [row] = await tx
    .update(refunds)
    .set({ status: 'done', updatedAt: new Date() })
    .where(and(eq(refunds.id, id), eq(refunds.status, from)))
    .returning();
  return row;
}

export async function selectRefunds(tx: Database, query: ListRefundsQuery) {
  const wanted = and(
    query.status === undefined ? undefined : eq(refunds.status, query.status),
    query.orderId === undefined ? undefined : eq(refunds.orderId, query.orderId),
  );
  const { limit, offset } = pageWindow(query);
  const columns = { created_at: refunds.createdAt };
  const [rows, total] = await Promise.all([
    tx
      .select()
      .from(refunds)
      .where(wanted)
      .orderBy(...sortOrder(query, columns, refunds.id))
      .limit(limit)
      .offset(offset),
    tx.$count(refunds, wanted),
  ]);
  return { rows, total };
}

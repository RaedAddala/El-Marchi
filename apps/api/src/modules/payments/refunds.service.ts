import {
  PAYMENT_PROBLEM_CODES,
  PROBLEM_CODES,
  type ListRefundsQuery,
  type Page,
  type Refund,
  type RefundReason,
} from '@el-marchi/contracts';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import * as z from 'zod';
import { Db } from '../../platform/db/db.js';
import { toPage } from '../../platform/db/listing.js';
import { ProblemException } from '../../platform/http/problem.js';
import { defineJob } from '../../platform/jobs/job.js';
import { Jobs } from '../../platform/jobs/jobs.service.js';
import { OrdersService, refundDue, type PaidOrder } from '../orders/index.js';
import { PaymentMethods } from './payment-methods.js';
import {
  findPayment,
  findRefund,
  finishRefund,
  insertRefund,
  selectRefunds,
  sumRefunds,
  type RefundRow,
} from './payments.queries.js';

const sending = defineJob('refund', z.object({ refundId: z.uuid() }));

const refused = (code: string, params?: { available: number }): ProblemException =>
  new ProblemException(409, code, params && { params });

@Injectable()
export class RefundsService implements OnModuleInit {
  constructor(
    private readonly db: Db,
    private readonly orders: OrdersService,
    private readonly methods: PaymentMethods,
    private readonly jobs: Jobs,
  ) {}

  onModuleInit(): void {
    this.jobs.handle(refundDue, async ({ orderId, amountMinor, reason, key }) => {
      await this.db.transaction(async () => {
        const order = await this.orders.holdPaid(orderId);
        if (!order || (await findRefund(this.db.tx, { key }))) return;
        // Staff may have given some of it back already.
        const left = order.totalMinor - (await sumRefunds(this.db.tx, orderId));
        if (left > 0) await this.open(order, Math.min(left, amountMinor), reason, key);
      });
    });
    this.jobs.handle(sending, ({ refundId }) => this.send(refundId));
  }

  async create(orderId: string, amountMinor: number, givenKey: string): Promise<Refund> {
    const key = `staff:${orderId}:${givenKey}`;
    const refund = await this.db.transaction(async () => {
      const order = await this.orders.holdPaid(orderId);
      const known = await findRefund(this.db.tx, { key });
      if (known) return known;
      if (!order) throw refused(PAYMENT_PROBLEM_CODES.notPaid);
      const available = order.totalMinor - (await sumRefunds(this.db.tx, orderId));
      if (amountMinor > available) {
        throw refused(PAYMENT_PROBLEM_CODES.refundTooLarge, { available });
      }
      return this.open(order, amountMinor, 'staff', key);
    });
    return this.describeOne(refund);
  }

  async list(query: ListRefundsQuery): Promise<Page<Refund>> {
    const { rows, total } = await selectRefunds(this.db.tx, query);
    return toPage(await this.describe(rows), { total }, query);
  }

  /** By staff, who have sent the money themselves. */
  async confirm(id: string): Promise<Refund> {
    if (!(await findRefund(this.db.tx, { id }))) {
      throw new ProblemException(404, PROBLEM_CODES.notFound);
    }
    const done = await this.finish(id, 'by_hand');
    if (!done) throw refused(PAYMENT_PROBLEM_CODES.invalidTransition);
    return this.describeOne(done);
  }

  private async open(
    order: PaidOrder,
    amountMinor: number,
    reason: RefundReason,
    key: string,
  ): Promise<RefundRow> {
    const isPaidOnline = (await findPayment(this.db.tx, order.id)) !== undefined;
    const canSend =
      isPaidOnline && this.methods.findOnline(order.paymentMethod)?.refund !== undefined;
    const status = canSend ? 'pending' : 'by_hand';
    const refund = { orderId: order.id, amountMinor, reason, status, key } as const;
    const row = await insertRefund(this.db.tx, refund);
    if (canSend) await this.jobs.send(sending, { refundId: row.id });
    return row;
  }

  /** Done twice, it pays once: the provider knows the id. */
  private async send(id: string): Promise<void> {
    const refund = await findRefund(this.db.tx, { id });
    if (refund?.status !== 'pending') return;
    const payment = await findPayment(this.db.tx, refund.orderId);
    const provider = payment && this.methods.findOnline(payment.provider);
    if (!payment || !provider?.refund) throw new Error(`Nobody can send the refund ${id}`);
    await provider.refund(payment.ref, refund.amountMinor, id);
    await this.finish(id, 'pending');
  }

  private async finish(id: string, from: 'pending' | 'by_hand'): Promise<RefundRow | undefined> {
    return this.db.transaction(async () => {
      const done = await finishRefund(this.db.tx, id, from);
      if (done) await this.orders.recordRefund(done.orderId, done.amountMinor);
      return done;
    });
  }

  private async describeOne(row: RefundRow): Promise<Refund> {
    const [refund] = await this.describe([row]);
    if (!refund) throw new ProblemException(404, PROBLEM_CODES.notFound);
    return refund;
  }

  private async describe(rows: readonly RefundRow[]): Promise<Refund[]> {
    const orders = await this.orders.readFacts(rows.map(({ orderId }) => orderId));
    return rows.flatMap(({ id, orderId, amountMinor, reason, status, createdAt }) => {
      const order = orders.get(orderId);
      if (!order) return [];
      const { number: orderNumber, paymentMethod, currency } = order;
      const amount = { amount: amountMinor, currency };
      const at = createdAt.toISOString();
      return [{ id, orderId, orderNumber, paymentMethod, amount, reason, status, createdAt: at }];
    });
  }
}

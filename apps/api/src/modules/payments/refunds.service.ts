import {
  PAYMENT_PROBLEM_CODES,
  PROBLEM_CODES,
  type Created,
  type ListRefundsQuery,
  type Page,
  type Refund,
  type RefundReason,
} from '@el-marchi/contracts';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import * as z from 'zod';
import { Db } from '../../platform/db/db.js';
import { toPage } from '../../platform/db/listing.js';
import { notFound, refused } from '../../platform/http/problem.js';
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
} from './payments.queries.js';

const sending = { name: 'refund', schema: z.object({ refundId: z.uuid() }) };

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
        if (!order || (await findRefund(this.db.tx, { key }, 'id'))) return;
        const left = await this.leftOf(orderId, order);
        if (left > 0) await this.open(orderId, order, Math.min(left, amountMinor), reason, key);
      });
    });
    this.jobs.handle(sending, ({ refundId }) => this.send(refundId));
  }

  async create(orderId: string, amountMinor: number, givenKey: string): Promise<Created> {
    const key = `staff:${orderId}:${givenKey}`;
    return this.db.transaction(async () => {
      const order = await this.orders.holdPaid(orderId);
      const known = await findRefund(this.db.tx, { key }, 'id');
      if (known) return known;
      if (!order) throw refused(PAYMENT_PROBLEM_CODES.notPaid);
      const available = await this.leftOf(orderId, order);
      if (amountMinor > available) {
        throw refused(PAYMENT_PROBLEM_CODES.refundTooLarge, { available });
      }
      return this.open(orderId, order, amountMinor, 'staff', key);
    });
  }

  async confirm(id: string): Promise<void> {
    if (!(await findRefund(this.db.tx, { id }, 'id'))) throw notFound();
    if (!(await this.finish(id, 'by_hand'))) throw refused(PROBLEM_CODES.invalidTransition);
  }

  private async leftOf(id: string, { totalMinor }: PaidOrder): Promise<number> {
    return totalMinor - (await sumRefunds(this.db.tx, id));
  }

  private async open(
    orderId: string,
    { paymentMethod }: PaidOrder,
    amountMinor: number,
    reason: RefundReason,
    key: string,
  ): Promise<Created> {
    const isPaidOnline = (await findPayment(this.db.tx, orderId, 'orderId')) !== undefined;
    const canSend = isPaidOnline && this.methods.findOnline(paymentMethod)?.refund !== undefined;
    const status = canSend ? 'pending' : 'by_hand';
    const refund = { orderId, amountMinor, reason, status, key } as const;
    const row = await insertRefund(this.db.tx, refund);
    if (canSend) await this.jobs.send(sending, { refundId: row.id });
    return row;
  }

  private async send(id: string): Promise<void> {
    const refund = await findRefund(this.db.tx, { id }, 'orderId', 'amountMinor', 'status');
    if (refund?.status !== 'pending') return;
    const payment = await findPayment(this.db.tx, refund.orderId, 'provider', 'ref');
    const provider = payment && this.methods.findOnline(payment.provider);
    if (!payment || !provider?.refund) throw new Error(`Nobody can send the refund ${id}`);
    await provider.refund(payment.ref, refund.amountMinor, id);
    await this.finish(id, 'pending');
  }

  private async finish(id: string, from: 'pending' | 'by_hand'): Promise<boolean> {
    return this.db.transaction(async () => {
      const done = await finishRefund(this.db.tx, id, from);
      if (done) await this.orders.recordRefund(done.orderId, done.amountMinor);
      return done !== undefined;
    });
  }

  async list(query: ListRefundsQuery): Promise<Page<Refund>> {
    const { rows, total } = await selectRefunds(this.db.tx, query);
    const orders = await this.orders.forRefunds(rows.map(({ orderId }) => orderId));
    const items = rows.flatMap(({ id, orderId, amountMinor, reason, status, createdAt }) => {
      const order = orders.get(orderId);
      if (!order) return [];
      const { number: orderNumber, paymentMethod, currency } = order;
      const amount = { amount: amountMinor, currency };
      const at = createdAt.toISOString();
      return [{ id, orderNumber, paymentMethod, amount, reason, status, createdAt: at }];
    });
    return toPage(items, { total }, query);
  }
}

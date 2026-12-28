import {
  isStaff,
  next,
  ORDER_PROBLEM_CODES,
  PAYMENT_TRANSITIONS,
  PROBLEM_CODES,
  refundReasonSchema,
  SELLER_ORDER_TRANSITIONS,
  type ListSellerOrdersQuery,
  type Order,
  type Page,
  type PageQuery,
  type PaymentAction,
  type SellerOrder,
  type SellerOrderAction,
} from '@el-marchi/contracts';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import * as z from 'zod';
import type { CurrentUser } from '../../platform/auth/current-user.js';
import { InjectConfig, type Config } from '../../platform/config/config.js';
import { Db } from '../../platform/db/db.js';
import { toPage } from '../../platform/db/listing.js';
import { ProblemException } from '../../platform/http/problem.js';
import { defineJob } from '../../platform/jobs/job.js';
import { Jobs } from '../../platform/jobs/jobs.service.js';
import { ProductsService, SellersService } from '../catalog/index.js';
import { OrderMailService } from './order-mail.service.js';
import { canBeCancelled, canBePaid, OrderReader } from './order-reader.js';
import {
  findManagedPart,
  findOrder,
  findOrderOf,
  forgetDeliveries,
  holdOrder,
  insertMovements,
  movePart,
  movePayment,
  selectItems,
  selectManagedParts,
  selectOrders,
  selectOrdersOf,
  selectOverdue,
  selectParts,
  setPayBy,
  setRefunded,
  type OrderRow,
  type SellerOrderRow,
} from './orders.queries.js';

const expiry = defineJob('order_expiry', z.object({}));
const retention = defineJob('order_retention', z.object({}));

/** Queued with the change that causes it, and handled by whoever took the money. */
export const refundDue = defineJob(
  'refund_due',
  z.object({
    orderId: z.uuid(),
    amountMinor: z.int().positive(),
    reason: refundReasonSchema,
    /** The same cause never opens two. */
    key: z.string(),
  }),
);

/** For the answer to a payment made at the last moment. */
const GRACE_MS = 15 * 60_000;

export interface PayableOrder {
  readonly id: string;
  readonly number: string;
  readonly locale: string;
  readonly paymentMethod: string;
  readonly totalMinor: number;
  readonly currency: string;
  readonly payBy: Date;
}

export type PaidOrder = Omit<PayableOrder, 'payBy'>;

const notFound = (): ProblemException => new ProblemException(404, PROBLEM_CODES.notFound);
const refused = (code: string): ProblemException => new ProblemException(409, code);

@Injectable()
export class OrdersService implements OnModuleInit {
  constructor(
    private readonly db: Db,
    private readonly products: ProductsService,
    private readonly sellers: SellersService,
    private readonly reader: OrderReader,
    private readonly jobs: Jobs,
    private readonly mail: OrderMailService,
    @InjectConfig() private readonly config: Config,
  ) {}

  onModuleInit(): void {
    this.jobs.handle(expiry, () => this.expire(), { cron: '*/5 * * * *' });
    this.jobs.handle(retention, () => this.forget(), { cron: '17 4 * * *' });
  }

  async list(userId: string, query: PageQuery): Promise<Page<Order>> {
    const { rows, total } = await selectOrdersOf(this.db.tx, userId, query);
    return toPage(await this.reader.orders(rows), { total }, query);
  }

  async read(userId: string, id: string): Promise<Order> {
    return this.describe(await findOrderOf(this.db.tx, userId, { id }));
  }

  /** By the customer, who has all of it or nothing. */
  async cancel(userId: string, id: string): Promise<Order> {
    await this.db.transaction(async () => {
      const order = await holdOrder(this.db.tx, id);
      if (order?.userId !== userId) throw notFound();
      const parts = await selectParts(this.db.tx, [id]);
      const isDone = parts.every(({ status }) => status === 'cancelled');
      if (isDone || !canBeCancelled(order, parts)) {
        throw refused(ORDER_PROBLEM_CODES.invalidTransition);
      }
      await this.cancelAll(order);
    });
    return this.read(userId, id);
  }

  async readAny(id: string): Promise<Order> {
    return this.describe(await findOrder(this.db.tx, id));
  }

  /** By staff, who have seen a transfer arrive. Paid online, only the provider says so. */
  async confirmPayment(id: string): Promise<Order> {
    const order = await this.db.transaction(async () => {
      const held = await holdOrder(this.db.tx, id);
      if (!held) throw notFound();
      if (held.paymentStatus !== 'unpaid' || held.paymentInstructions === null) {
        throw refused(ORDER_PROBLEM_CODES.invalidTransition);
      }
      await this.pay(held, 'receive');
      return holdOrder(this.db.tx, id);
    });
    return this.describe(order);
  }

  async readPayable(userId: string, id: string): Promise<PayableOrder> {
    const order = await findOrderOf(this.db.tx, userId, { id });
    if (!order) throw notFound();
    const { payBy } = order;
    if (payBy === null || !canBePaid(order, new Date())) {
      throw refused(ORDER_PROBLEM_CODES.invalidTransition);
    }
    return { ...order, payBy };
  }

  async readFacts(ids: readonly string[]): Promise<ReadonlyMap<string, PaidOrder>> {
    const rows = await selectOrders(this.db.tx, [...new Set(ids)]);
    return new Map(rows.map((order) => [order.id, order]));
  }

  async waitUntil(id: string, payBy: Date): Promise<void> {
    await setPayBy(this.db.tx, id, payBy);
  }

  /** The provider has the money. Of an order that was given up by then, all of it goes back. */
  async receivePayment(id: string): Promise<void> {
    const order = await holdOrder(this.db.tx, id);
    if (!order || !(await this.pay(order, 'receive'))) return;
    if (order.paymentStatus === 'unpaid') {
      await this.mail.confirm(id);
      return;
    }
    await this.jobs.send(refundDue, {
      orderId: id,
      amountMinor: order.totalMinor,
      reason: 'late',
      key: `late:${id}`,
    });
  }

  /** Until the transaction ends, nobody else refunds it. */
  async holdPaid(id: string): Promise<PaidOrder | undefined> {
    const order = await holdOrder(this.db.tx, id);
    if (!order) throw notFound();
    return order.paymentStatus === 'paid' ? order : undefined;
  }

  async recordRefund(id: string, amountMinor: number): Promise<void> {
    const order = await holdOrder(this.db.tx, id);
    if (!order) throw notFound();
    const refunded = order.refundedMinor + amountMinor;
    await setRefunded(this.db.tx, id, refunded);
    if (refunded === order.totalMinor) await this.pay(order, 'refund');
  }

  async listManaged(query: ListSellerOrdersQuery, worker: CurrentUser): Promise<Page<SellerOrder>> {
    const { rows, total } = await selectManagedParts(this.db.tx, query, await this.shopOf(worker));
    return toPage(await this.reader.sellerOrders(rows), { total }, query);
  }

  async readManaged(id: string, worker: CurrentUser): Promise<SellerOrder> {
    const part = await findManagedPart(this.db.tx, id, await this.shopOf(worker));
    const [sellerOrder] = part ? await this.reader.sellerOrders([part]) : [];
    if (!sellerOrder) throw notFound();
    return sellerOrder;
  }

  async act(id: string, action: SellerOrderAction, worker: CurrentUser): Promise<SellerOrder> {
    const shop = await this.shopOf(worker);
    await this.db.transaction(async () => {
      const known = await findManagedPart(this.db.tx, id, shop);
      const order = known && (await holdOrder(this.db.tx, known.orderId));
      // Read again: it may have moved while the order was not held yet.
      const part = await findManagedPart(this.db.tx, id, shop);
      if (!order || !part) throw notFound();
      if (order.paymentStatus === 'unpaid' && action !== 'cancel') {
        throw refused(ORDER_PROBLEM_CODES.awaitingPayment);
      }
      const isRefunded = order.paymentStatus === 'refunded' && action !== 'deliver';
      const to = isRefunded ? undefined : next(SELLER_ORDER_TRANSITIONS, part.status, action);
      if (!to || !(await movePart(this.db.tx, id, part.status, to))) {
        throw refused(ORDER_PROBLEM_CODES.invalidTransition);
      }
      if (to === 'cancelled') await this.undo(order, [part]);
      await this.settle(order);
    });
    return this.readManaged(id, worker);
  }

  /** Whose orders they see: staff those of every shop. */
  async shopOf(worker: CurrentUser): Promise<string | undefined> {
    return isStaff(worker.roles) ? undefined : (await this.sellers.shopOf(worker.id)).id;
  }

  private async describe(row: OrderRow | undefined): Promise<Order> {
    const [order] = row ? await this.reader.orders([row]) : [];
    if (!order) throw notFound();
    return order;
  }

  private async cancelAll(order: OrderRow): Promise<void> {
    const parts = await selectParts(this.db.tx, [order.id]);
    const open = parts.filter(({ status }) => status === 'pending');
    for (const { id } of open) {
      // eslint-disable-next-line no-await-in-loop -- one connection, and a handful of shops
      await movePart(this.db.tx, id, 'pending', 'cancelled');
    }
    await this.undo(order, open);
    await this.settle(order);
  }

  /** The goods go back on the shelf, and what was paid for them to the customer. */
  private async undo(order: OrderRow, parts: readonly SellerOrderRow[]): Promise<void> {
    const ids = parts.map(({ id }) => id);
    const items = await selectItems(this.db.tx, ids);
    const changes = items.map(({ productId, sellerOrderId, quantity }) => ({
      productId,
      sellerOrderId,
      change: quantity,
    }));
    await this.products.changeStock(changes);
    await insertMovements(this.db.tx, changes);
    if (order.paymentStatus !== 'paid') return;
    for (const { id, subtotalMinor, shippingMinor } of parts) {
      const amountMinor = subtotalMinor + shippingMinor;
      if (amountMinor === 0) continue;
      const due = { orderId: order.id, amountMinor, key: `cancelled:${id}` };
      // eslint-disable-next-line no-await-in-loop -- one connection, and a handful of shops
      await this.jobs.send(refundDue, { ...due, reason: 'cancelled' });
    }
  }

  /** The payment follows the parcels: nothing left to pay for, or all of it handed over. */
  private async settle(order: OrderRow): Promise<void> {
    const parts = await selectParts(this.db.tx, [order.id]);
    const open = parts.filter(({ status }) => status !== 'cancelled');
    if (open.length === 0) await this.pay(order, 'cancel');
    else if (open.every(({ status }) => status === 'delivered')) await this.pay(order, 'collect');
  }

  private async pay(order: OrderRow, action: PaymentAction): Promise<boolean> {
    const to = next(PAYMENT_TRANSITIONS, order.paymentStatus, action);
    return to !== undefined && movePayment(this.db.tx, order.id, order.paymentStatus, to);
  }

  private async expire(): Promise<void> {
    for (const id of await selectOverdue(this.db.tx, new Date(Date.now() - GRACE_MS))) {
      // eslint-disable-next-line no-await-in-loop -- each on its own: one that fails holds up no other for long
      await this.db.transaction(async () => {
        const order = await holdOrder(this.db.tx, id);
        // Paid at the last moment.
        if (order?.paymentStatus === 'unpaid') await this.cancelAll(order);
      });
    }
  }

  private async forget(): Promise<void> {
    const before = new Date();
    before.setMonth(before.getMonth() - Math.round(this.config.orderKeepYears * 12));
    await forgetDeliveries(this.db.tx, before);
  }
}

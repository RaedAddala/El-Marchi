import {
  isStaff,
  next,
  ORDER_PROBLEM_CODES,
  PAYMENT_TRANSITIONS,
  PROBLEM_CODES,
  refundReasonSchema,
  SELLER_ORDER_TRANSITIONS,
  type ListSellerOrdersQuery,
  type ManagedOrder,
  type Order,
  type OrderSummary,
  type Page,
  type PageQuery,
  type PaymentAction,
  type PlacedOrder,
  type SellerOrder,
  type SellerOrderAction,
  type SellerOrderSummary,
} from '@el-marchi/contracts';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import * as z from 'zod';
import type { CurrentUser } from '../../platform/auth/current-user.js';
import { InjectConfig, type Config } from '../../platform/config/config.js';
import { Db } from '../../platform/db/db.js';
import { toPage } from '../../platform/db/listing.js';
import { notFound, refused } from '../../platform/http/problem.js';
import { Jobs } from '../../platform/jobs/jobs.service.js';
import { ProductsService, SellersService } from '../catalog/index.js';
import { OrderMailService } from './order-mail.service.js';
import {
  canBeCancelled,
  canBePaid,
  isConfirmedByHand,
  LISTED,
  listedPart,
  MANAGED,
  OrderReader,
  SHOWN,
  totalOf,
} from './order-reader.js';
import {
  cancelPending,
  findManagedPart,
  findOrder,
  forgetDeliveries,
  LISTED_PART,
  movePart,
  movePayment,
  selectItems,
  selectManagedParts,
  selectOrders,
  selectOrdersOf,
  selectOverdue,
  selectParts,
  updateOrder,
  type OrderFields,
  type OrderRow,
} from './orders.queries.js';

const expiry = { name: 'order_expiry', schema: z.object({}) };
const retention = { name: 'order_retention', schema: z.object({}) };

export const refundDue = {
  name: 'refund_due',
  schema: z.object({
    orderId: z.uuid(),
    amountMinor: z.int().positive(),
    reason: refundReasonSchema,
    key: z.string(),
  }),
};

const EVERYTHING = { page: 1, pageSize: 10_000 };
const PAYABLE = ['paymentStatus', 'paymentInstructions', 'payBy'] as const;

const GRACE_MS = 15 * 60_000;

export type PaidOrder = Pick<OrderRow, 'paymentMethod' | 'totalMinor'>;

type Payment = Pick<OrderRow, 'id' | 'paymentStatus'>;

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

  async list(userId: string, query: PageQuery): Promise<Page<OrderSummary>> {
    const { rows, total } = await selectOrdersOf(this.db.tx, userId, query, ...LISTED);
    return toPage(await this.reader.list(rows), { total }, query);
  }

  async export(userId: string): Promise<Order[]> {
    const { rows } = await selectOrdersOf(this.db.tx, userId, EVERYTHING, ...SHOWN);
    return this.reader.read(rows);
  }

  async read(userId: string, id: string): Promise<Order> {
    const row = await findOrder(this.db.tx, { id, userId }, ...SHOWN);
    const [order] = row ? await this.reader.read([row]) : [];
    if (!order) throw notFound();
    return order;
  }

  async readPlaced(userId: string, id: string): Promise<PlacedOrder> {
    const order = await findOrder(this.db.tx, { id, userId }, ...PAYABLE);
    if (!order) throw notFound();
    return { id, canBePaid: canBePaid(order, new Date()) };
  }

  async cancel(userId: string, id: string): Promise<Order> {
    await this.db.transaction(async () => {
      const order = await this.hold(id, 'id', 'userId', 'paymentStatus');
      if (order.userId !== userId) throw notFound();
      const parts = await selectParts(this.db.tx, [id], 'status');
      if (!canBeCancelled(order, parts)) throw refused(PROBLEM_CODES.invalidTransition);
      await this.cancelAll(order);
    });
    return this.read(userId, id);
  }

  async readManaged(id: string): Promise<ManagedOrder> {
    const order = await findOrder(this.db.tx, { id }, ...MANAGED);
    if (!order) throw notFound();
    return this.reader.managed(order);
  }

  async confirmPayment(id: string): Promise<void> {
    await this.db.transaction(async () => {
      const order = await this.hold(id, 'id', 'paymentStatus', 'paymentInstructions');
      if (!isConfirmedByHand(order)) throw refused(PROBLEM_CODES.invalidTransition);
      await this.pay(order, 'receive');
    });
  }

  async readPayable(userId: string, id: string) {
    const order = await findOrder(
      this.db.tx,
      { id, userId },
      ...PAYABLE,
      'id',
      'number',
      'locale',
      'paymentMethod',
      'totalMinor',
      'currency',
    );
    if (!order) throw notFound();
    const { payBy } = order;
    if (payBy === null || !canBePaid(order, new Date())) {
      throw refused(PROBLEM_CODES.invalidTransition);
    }
    return { ...order, payBy };
  }

  async localeOf(id: string): Promise<string | undefined> {
    return (await findOrder(this.db.tx, { id }, 'locale'))?.locale;
  }

  async forRefunds(ids: readonly string[]) {
    const rows = await selectOrders(
      this.db.tx,
      [...new Set(ids)],
      'id',
      'number',
      'paymentMethod',
      'currency',
    );
    return new Map(rows.map((order) => [order.id, order]));
  }

  async waitUntil(id: string, payBy: Date): Promise<void> {
    await updateOrder(this.db.tx, id, { payBy });
  }

  async receivePayment(id: string): Promise<void> {
    const order = await this.hold(id, 'id', 'paymentStatus', 'totalMinor');
    if (!(await this.pay(order, 'receive'))) return;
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

  async holdPaid(id: string): Promise<PaidOrder | undefined> {
    const order = await this.hold(id, 'paymentStatus', 'paymentMethod', 'totalMinor');
    return order.paymentStatus === 'paid' ? order : undefined;
  }

  async recordRefund(id: string, amountMinor: number): Promise<void> {
    const order = await this.hold(id, 'id', 'paymentStatus', 'totalMinor', 'refundedMinor');
    const refundedMinor = order.refundedMinor + amountMinor;
    await updateOrder(this.db.tx, id, { refundedMinor });
    if (refundedMinor === order.totalMinor) await this.pay(order, 'refund');
  }

  async listParts(
    query: ListSellerOrdersQuery,
    worker: CurrentUser,
  ): Promise<Page<SellerOrderSummary>> {
    const { rows, total } = await selectManagedParts(this.db.tx, query, await this.shopOf(worker));
    return toPage(rows.map(listedPart), { total }, query);
  }

  async readPart(id: string, worker: CurrentUser): Promise<SellerOrder> {
    const shop = await this.shopOf(worker);
    const part = await findManagedPart(
      this.db.tx,
      id,
      shop,
      ...LISTED_PART,
      'orderId',
      'paymentMethod',
      'delivery',
    );
    if (!part) throw notFound();
    return this.reader.sellerOrder(part);
  }

  async act(id: string, action: SellerOrderAction, worker: CurrentUser): Promise<SellerOrder> {
    const shop = await this.shopOf(worker);
    await this.db.transaction(async () => {
      const found = await findManagedPart(this.db.tx, id, shop, 'orderId');
      if (!found) throw notFound();
      const order = await this.hold(found.orderId, 'id', 'paymentStatus');
      // Read again under the lock.
      const part = await findManagedPart(this.db.tx, id, shop, 'status');
      if (!part) throw notFound();
      if (order.paymentStatus === 'unpaid' && action !== 'cancel') {
        throw refused(ORDER_PROBLEM_CODES.awaitingPayment);
      }
      const isRefunded = order.paymentStatus === 'refunded' && action !== 'deliver';
      const to = isRefunded ? undefined : next(SELLER_ORDER_TRANSITIONS, part.status, action);
      if (!to || !(await movePart(this.db.tx, id, part.status, to))) {
        throw refused(PROBLEM_CODES.invalidTransition);
      }
      if (to === 'cancelled') await this.undo(order, [id]);
      await this.settle(order);
    });
    return this.readPart(id, worker);
  }

  async shopOf(worker: CurrentUser): Promise<string | undefined> {
    return isStaff(worker.roles) ? undefined : (await this.sellers.shopOf(worker.id)).id;
  }

  private async hold<Named extends OrderFields>(id: string, ...names: Named) {
    const order = await findOrder(this.db.tx, { id, hold: true }, ...names);
    if (!order) throw notFound();
    return order;
  }

  private async cancelAll(order: Payment): Promise<void> {
    await this.undo(order, await cancelPending(this.db.tx, order.id));
    await this.settle(order);
  }

  private async undo(order: Payment, ids: readonly string[]): Promise<void> {
    const items = await selectItems(this.db.tx, ids, 'productId', 'quantity');
    await this.products.changeStock(
      items.map(({ productId, quantity }) => ({ productId, change: quantity })),
    );
    if (order.paymentStatus !== 'paid') return;
    const parts = await selectParts(this.db.tx, [order.id], 'id', 'subtotalMinor', 'shippingMinor');
    for (const part of parts.filter(({ id }) => ids.includes(id))) {
      const amountMinor = totalOf(part);
      if (amountMinor === 0) continue;
      const due = { orderId: order.id, amountMinor, key: `cancelled:${part.id}` };
      // eslint-disable-next-line no-await-in-loop -- one connection, and a handful of shops
      await this.jobs.send(refundDue, { ...due, reason: 'cancelled' });
    }
  }

  private async settle(order: Payment): Promise<void> {
    const parts = await selectParts(this.db.tx, [order.id], 'status');
    const open = parts.filter(({ status }) => status !== 'cancelled');
    if (open.length === 0) await this.pay(order, 'cancel');
    else if (open.every(({ status }) => status === 'delivered')) await this.pay(order, 'collect');
  }

  private async pay(order: Payment, action: PaymentAction): Promise<boolean> {
    const to = next(PAYMENT_TRANSITIONS, order.paymentStatus, action);
    return to !== undefined && movePayment(this.db.tx, order.id, order.paymentStatus, to);
  }

  private async expire(): Promise<void> {
    for (const id of await selectOverdue(this.db.tx, new Date(Date.now() - GRACE_MS))) {
      // eslint-disable-next-line no-await-in-loop -- each on its own: one that fails holds up no other for long
      await this.db.transaction(async () => {
        const order = await findOrder(this.db.tx, { id, hold: true }, 'id', 'paymentStatus');
        if (order?.paymentStatus !== 'unpaid') return;
        await this.cancelAll(order);
      });
    }
  }

  private async forget(): Promise<void> {
    const before = new Date();
    before.setMonth(before.getMonth() - Math.round(this.config.orderKeepYears * 12));
    await forgetDeliveries(this.db.tx, before);
  }
}

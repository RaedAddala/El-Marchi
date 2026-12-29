import { ORDER_PROBLEM_CODES, type PaymentPage } from '@el-marchi/contracts';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import * as z from 'zod';
import { InjectConfig, type Config } from '../../platform/config/config.js';
import { Db } from '../../platform/db/db.js';
import { describeError, notFound, refused } from '../../platform/http/problem.js';
import { Jobs } from '../../platform/jobs/jobs.service.js';
import { OrdersService } from '../orders/index.js';
import { PaymentMethods } from './payment-methods.js';
import { unavailable, type WebhookMessage } from './payment-provider.js';
import {
  findPayment,
  findPaymentByRef,
  insertPayment,
  markPaid,
  selectOpenPayments,
  type PaymentRow,
} from './payments.queries.js';

const reconciliation = { name: 'payment_reconciliation', schema: z.object({}) };

/** Stripe's minimum is 30. */
const SHORTEST_PAGE_MS = 31 * 60_000;
const STILL_ASKED_MS = 24 * 60 * 60_000;

@Injectable()
export class PaymentsService implements OnModuleInit {
  constructor(
    private readonly db: Db,
    private readonly orders: OrdersService,
    private readonly methods: PaymentMethods,
    private readonly jobs: Jobs,
    private readonly logger: PinoLogger,
    @InjectConfig() private readonly config: Config,
  ) {
    this.logger.setContext(PaymentsService.name);
  }

  onModuleInit(): void {
    this.jobs.handle(reconciliation, () => this.reconcile(), { cron: '*/5 * * * *' });
  }

  async start(userId: string, orderId: string): Promise<PaymentPage> {
    const order = await this.orders.readPayable(userId, orderId);
    const known = await findPayment(this.db.tx, orderId, 'url');
    if (known) return { url: known.url };

    const { paymentMethod, totalMinor: amountMinor, currency } = order;
    const provider = this.methods.findOnline(paymentMethod);
    if (!provider) throw refused(ORDER_PROBLEM_CODES.paymentUnavailable);
    const { publicOrigin } = this.config;
    const page = this.pageOf(order);
    const expiresAt = new Date(Math.max(order.payBy.getTime(), Date.now() + SHORTEST_PAGE_MS));
    const started = await provider
      .start({
        orderId,
        orderNumber: order.number,
        amountMinor,
        currency,
        expiresAt,
        returnUrl: `${page}?returned=true`,
        cancelUrl: page,
        webhookUrl: `${publicOrigin}/api/v1/payments/webhooks/${provider.id}`,
      })
      .catch(unavailable);
    await this.db.transaction(async () => {
      const payment = { orderId, provider: provider.id, ...started, amountMinor, currency };
      if (await insertPayment(this.db.tx, { ...payment, expiresAt })) {
        await this.orders.waitUntil(orderId, expiresAt);
      }
    });
    return { url: (await findPayment(this.db.tx, orderId, 'url'))?.url ?? started.url };
  }

  async hear(providerId: string, message: WebhookMessage): Promise<PaymentRow | undefined> {
    const provider = this.methods.findOnline(providerId);
    if (!provider) throw notFound();
    const ref = provider.readWebhook(message);
    return ref === undefined ? undefined : findPaymentByRef(this.db.tx, providerId, ref);
  }

  /** The only place where an order becomes paid online. */
  async refresh(payment: PaymentRow): Promise<void> {
    const provider = this.methods.findOnline(payment.provider);
    if (payment.paidAt || !provider) return;
    const { isPaid, amountMinor, currency } = await provider.check(payment.ref);
    if (!isPaid) return;
    const { orderId, provider: name, ref } = payment;
    if (amountMinor !== payment.amountMinor || currency !== payment.currency) {
      const facts = { orderId, provider: name, ref, amountMinor, currency };
      this.logger.error(facts, 'Another amount was paid than was asked for; look at it by hand');
      return;
    }
    await this.db.transaction(async () => {
      if (await markPaid(this.db.tx, orderId)) await this.orders.receivePayment(orderId);
    });
  }

  async refreshQuietly(payment: PaymentRow): Promise<void> {
    try {
      await this.refresh(payment);
    } catch (error) {
      const facts = { err: describeError(error), provider: payment.provider, ref: payment.ref };
      this.logger.warn(facts, 'A payment could not be asked about; trying again');
    }
  }

  async pageAfter(payment: PaymentRow | undefined): Promise<string> {
    const id = payment?.orderId;
    const locale = id && (await this.orders.localeOf(id));
    return locale ? `${this.pageOf({ id, locale })}?returned=true` : this.config.publicOrigin;
  }

  private pageOf({ id, locale }: { readonly id: string; readonly locale: string }): string {
    return `${this.config.publicOrigin}/${locale}/account/orders/${id}`;
  }

  private async reconcile(): Promise<void> {
    const open = await selectOpenPayments(this.db.tx, new Date(Date.now() - STILL_ASKED_MS));
    for (const payment of open) {
      // eslint-disable-next-line no-await-in-loop -- a provider allows only so many questions a minute
      await this.refreshQuietly(payment);
    }
  }
}

import {
  ORDER_PROBLEM_CODES,
  PAYMENT_PROBLEM_CODES,
  PROBLEM_CODES,
  type PaymentPage,
} from '@el-marchi/contracts';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import * as z from 'zod';
import { InjectConfig, type Config } from '../../platform/config/config.js';
import { Db } from '../../platform/db/db.js';
import { describeError, ProblemException } from '../../platform/http/problem.js';
import { defineJob } from '../../platform/jobs/job.js';
import { Jobs } from '../../platform/jobs/jobs.service.js';
import { OrdersService } from '../orders/index.js';
import { PaymentMethods } from './payment-methods.js';
import type { WebhookMessage } from './payment-provider.js';
import {
  findPayment,
  findPaymentByRef,
  insertPayment,
  markPaid,
  selectOpenPayments,
  type PaymentRow,
} from './payments.queries.js';

const reconciliation = defineJob('payment_reconciliation', z.object({}));

/** Stripe opens no page for less than 30. */
const SHORTEST_PAGE_MS = 31 * 60_000;
/** A payment can be made in the last second, and the provider be out of reach just then. */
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

  /** The page to pay on: the same one until it is paid or the time is over. */
  async start(userId: string, orderId: string): Promise<PaymentPage> {
    const order = await this.orders.readPayable(userId, orderId);
    const known = await findPayment(this.db.tx, orderId);
    if (known) return { url: known.url };

    const { paymentMethod, totalMinor: amountMinor, currency } = order;
    const provider = this.methods.findOnline(paymentMethod);
    if (!provider) throw new ProblemException(409, ORDER_PROBLEM_CODES.paymentUnavailable);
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
      .catch((cause: unknown) => {
        throw new ProblemException(503, PAYMENT_PROBLEM_CODES.providerUnavailable, { cause });
      });
    await this.db.transaction(async () => {
      const payment = { orderId, provider: provider.id, ...started, amountMinor, currency };
      if (await insertPayment(this.db.tx, { ...payment, expiresAt })) {
        await this.orders.waitUntil(orderId, expiresAt);
      }
    });
    // A second click may have been faster; its page is the one the store knows.
    return { url: (await findPayment(this.db.tx, orderId))?.url ?? started.url };
  }

  /** Answers with the payment it was about, if it is one of ours. */
  async hear(providerId: string, message: WebhookMessage): Promise<PaymentRow | undefined> {
    const provider = this.methods.findOnline(providerId);
    if (!provider) throw new ProblemException(404, PROBLEM_CODES.notFound);
    const ref = provider.readWebhook(message);
    return ref === undefined ? undefined : findPaymentByRef(this.db.tx, providerId, ref);
  }

  /** The one place where an order becomes paid online: the provider itself was asked. */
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

  /** For whoever can do nothing about a provider that is out of reach. It is asked again later. */
  async refreshQuietly(payment: PaymentRow): Promise<void> {
    try {
      await this.refresh(payment);
    } catch (error) {
      const facts = { err: describeError(error), provider: payment.provider, ref: payment.ref };
      this.logger.warn(facts, 'A payment could not be asked about; trying again');
    }
  }

  /** Where to send a customer whose browser brings the message. */
  async pageAfter(payment: PaymentRow | undefined): Promise<string> {
    const orders = payment && (await this.orders.readFacts([payment.orderId]));
    const order = orders?.get(payment?.orderId ?? '');
    return order ? `${this.pageOf(order)}?returned=true` : this.config.publicOrigin;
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

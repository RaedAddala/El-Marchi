import {
  IDENTITY_PROBLEM_CODES,
  ORDER_PROBLEM_CODES,
  type Order,
  type PlaceOrder,
  type Quote,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import type { CurrentUser } from '../../platform/auth/current-user.js';
import { InjectConfig, type Config } from '../../platform/config/config.js';
import { ProblemException } from '../../platform/http/problem.js';
import { PlacementService, type PaymentTerms } from '../orders/index.js';
import { PaymentMethods } from './payment-methods.js';
import type { PaymentProvider } from './payment-provider.js';

const MINUTE_MS = 60_000;

@Injectable()
export class CheckoutService {
  constructor(
    private readonly placement: PlacementService,
    private readonly methods: PaymentMethods,
    @InjectConfig() private readonly config: Config,
  ) {}

  async quote(user: CurrentUser, addressId: string, locale: string): Promise<Quote> {
    const quote = await this.placement.quote(user.id, addressId, locale);
    return { ...quote, paymentMethods: this.methodsFor(quote.total.amount).map(({ id }) => id) };
  }

  async place(user: CurrentUser, order: PlaceOrder, key: string, locale: string): Promise<Order> {
    if (!user.emailVerified) {
      throw new ProblemException(403, IDENTITY_PROBLEM_CODES.emailNotVerified);
    }
    const { addressId, paymentMethod: method, total } = order;
    const provider = this.methodsFor(total).find(({ id }) => id === method);
    if (!provider) throw new ProblemException(409, ORDER_PROBLEM_CODES.paymentUnavailable);
    const payment = { method, ...this.termsOf(provider) };
    return this.placement.place({ userId: user.id, addressId, locale, key, total, payment });
  }

  private termsOf(provider: PaymentProvider): PaymentTerms {
    const now = new Date();
    if (provider.kind === 'offline') return provider.terms(now);
    const payBy = new Date(now.getTime() + this.config.orderUnpaidMinutes * MINUTE_MS);
    return { status: 'unpaid', instructions: null, payBy };
  }

  private methodsFor(amountMinor: number): PaymentProvider[] {
    const { currency, country } = this.config.store;
    return this.methods.for({ amountMinor, currency, country });
  }
}

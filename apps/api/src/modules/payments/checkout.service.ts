import {
  IDENTITY_PROBLEM_CODES,
  ORDER_PROBLEM_CODES,
  type PlacedOrder,
  type PlaceOrder,
  type Quote,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import type { CurrentUser } from '../../platform/auth/current-user.js';
import { InjectConfig, type Config } from '../../platform/config/config.js';
import { ProblemException, refused } from '../../platform/http/problem.js';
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
    const paymentMethods = this.methodsHere().map(({ id }) => id);
    const isPayable = paymentMethods.length > 0;
    const problem = quote.problem ?? (isPayable ? null : ORDER_PROBLEM_CODES.paymentUnavailable);
    return { ...quote, problem, paymentMethods };
  }

  async place(
    user: CurrentUser,
    order: PlaceOrder,
    key: string,
    locale: string,
  ): Promise<PlacedOrder> {
    if (!user.emailVerified) {
      throw new ProblemException(403, IDENTITY_PROBLEM_CODES.emailNotVerified);
    }
    const { addressId, paymentMethod: method, total } = order;
    const provider = this.methodsHere().find(({ id }) => id === method);
    if (!provider) throw refused(ORDER_PROBLEM_CODES.paymentUnavailable);
    const payment = { method, ...this.termsOf(provider) };
    return this.placement.place({ userId: user.id, addressId, locale, key, total, payment });
  }

  private termsOf(provider: PaymentProvider): PaymentTerms {
    const now = new Date();
    if (provider.kind === 'offline') return provider.terms(now);
    const payBy = new Date(now.getTime() + this.config.orderUnpaidMinutes * MINUTE_MS);
    return { status: 'unpaid', instructions: null, payBy };
  }

  private methodsHere(): PaymentProvider[] {
    return this.methods.for(this.config.store.currency);
  }
}

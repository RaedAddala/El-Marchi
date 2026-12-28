import { Module } from '@nestjs/common';
import { CONFIG, type Config } from '../../platform/config/config.js';
import { JobsModule } from '../../platform/jobs/jobs.module.js';
import { OrdersModule } from '../orders/index.js';
import { CheckoutController, QuoteController } from './checkout.controller.js';
import { CheckoutService } from './checkout.service.js';
import { PaymentMethods } from './payment-methods.js';
import {
  OrderRefundsController,
  PayController,
  RefundsController,
  WebhooksController,
} from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { RefundsService } from './refunds.service.js';

@Module({
  imports: [JobsModule, OrdersModule],
  controllers: [
    CheckoutController,
    OrderRefundsController,
    PayController,
    QuoteController,
    RefundsController,
    WebhooksController,
  ],
  providers: [
    CheckoutService,
    PaymentsService,
    RefundsService,
    {
      provide: PaymentMethods,
      inject: [CONFIG],
      useFactory: ({ paymentProviders }: Config) =>
        // eslint-disable-next-line n/no-process-env -- each provider names its own variables, so the configuration cannot know them
        PaymentMethods.load(paymentProviders, process.env),
    },
  ],
})
export class PaymentsModule {}

import {
  createRefundSchema,
  listRefundsQuerySchema,
  paymentPageSchema,
  refundSchema,
  type Created,
  type CreateRefund,
  type ListRefundsQuery,
  type Page,
  type PaymentPage,
  type Refund,
} from '@el-marchi/contracts';
import {
  Controller,
  Get,
  HttpStatus,
  Post,
  // eslint-disable-next-line el-marchi/declared-routes -- a customer's browser comes here, to go on
  Redirect,
  type HttpRedirectResponse,
} from '@nestjs/common';
import { Public, RecentAuth, Require } from '../../platform/auth/access.js';
import { CurrentUser } from '../../platform/auth/current-user.js';
import { resource } from '../../platform/http/resource.js';
import { Returns, ReturnsNothing } from '../../platform/http/response.js';
import { IdParam, SlugParam } from '../../platform/http/validation.js';
import { unavailable, type WebhookMessage } from './payment-provider.js';
import { PaymentsService } from './payments.service.js';
import { RefundsService } from './refunds.service.js';
import { Message, Webhook } from './webhook.js';

@Controller('me/orders/:id/pay')
export class PayController {
  constructor(private readonly payments: PaymentsService) {}

  @Post()
  @Require('update', 'Account')
  @Returns(paymentPageSchema)
  start(@IdParam() id: string, @CurrentUser() user: CurrentUser): Promise<PaymentPage> {
    return this.payments.start(user.id, id);
  }
}

@Controller('payments/webhooks/:provider')
export class WebhooksController {
  constructor(private readonly payments: PaymentsService) {}

  @Post()
  @Public()
  @Webhook()
  @ReturnsNothing()
  async hear(@SlugParam('provider') provider: string, @Message() message: WebhookMessage) {
    const payment = await this.payments.hear(provider, message);
    if (!payment) return;
    await this.payments.refresh(payment).catch(unavailable);
  }

  /** Some providers send it through the customer's browser, which must not see an error. */
  @Get()
  @Public()
  @Webhook()
  @Redirect()
  async hearFromBrowser(
    @SlugParam('provider') provider: string,
    @Message() message: WebhookMessage,
  ): Promise<HttpRedirectResponse> {
    const payment = await this.payments.hear(provider, message);
    if (payment) await this.payments.refreshQuietly(payment);
    return { url: await this.payments.pageAfter(payment), statusCode: HttpStatus.SEE_OTHER };
  }
}

const orderRefunds = resource({
  path: 'orders/:orderId/refunds',
  parentId: 'orderId',
  schema: refundSchema,
});

@Controller(orderRefunds.path)
export class OrderRefundsController {
  constructor(private readonly refunds: RefundsService) {}

  @orderRefunds.Create({ body: createRefundSchema, idempotent: true })
  @Require('create', 'Payment')
  @RecentAuth()
  create(orderId: string, { amount }: CreateRefund, key: string): Promise<Created> {
    return this.refunds.create(orderId, amount, key);
  }
}

const refunds = resource({ path: 'refunds', schema: refundSchema });

@Controller(refunds.path)
export class RefundsController {
  constructor(private readonly refunds: RefundsService) {}

  @refunds.List({ query: listRefundsQuerySchema })
  @Require('read', 'Payment')
  list(query: ListRefundsQuery): Promise<Page<Refund>> {
    return this.refunds.list(query);
  }

  @Post(':id/confirm')
  @Require('update', 'Payment')
  @RecentAuth()
  @ReturnsNothing()
  confirm(@IdParam() id: string): Promise<void> {
    return this.refunds.confirm(id);
  }
}

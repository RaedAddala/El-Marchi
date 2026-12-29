import {
  placedOrderSchema,
  placeOrderSchema,
  quoteQuerySchema,
  quoteSchema,
  type PlacedOrder,
  type PlaceOrder,
  type Quote,
  type QuoteQuery,
} from '@el-marchi/contracts';
import { Controller, Get } from '@nestjs/common';
import { Require } from '../../platform/auth/access.js';
import { CurrentUser } from '../../platform/auth/current-user.js';
import { resource } from '../../platform/http/resource.js';
import { Returns } from '../../platform/http/response.js';
import { ValidQuery } from '../../platform/http/validation.js';
import { RequestLocale } from '../../platform/i18n/request-locale.js';
import { CheckoutService } from './checkout.service.js';

@Controller('me/checkout')
export class QuoteController {
  constructor(private readonly checkout: CheckoutService) {}

  @Get()
  @Require('read', 'Account')
  @Returns(quoteSchema)
  quote(
    @ValidQuery(quoteQuerySchema) { addressId }: QuoteQuery,
    @CurrentUser() user: CurrentUser,
    @RequestLocale() locale: string,
  ): Promise<Quote> {
    return this.checkout.quote(user, addressId, locale);
  }
}

const orders = resource({ path: 'me/orders', schema: placedOrderSchema });

@Controller(orders.path)
export class CheckoutController {
  constructor(private readonly checkout: CheckoutService) {}

  @orders.Create({ body: placeOrderSchema, idempotent: true, answer: placedOrderSchema })
  @Require('update', 'Account')
  place(
    body: PlaceOrder,
    key: string,
    @CurrentUser() user: CurrentUser,
    @RequestLocale() locale: string,
  ): Promise<PlacedOrder> {
    return this.checkout.place(user, body, key, locale);
  }
}

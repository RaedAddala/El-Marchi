import {
  addToCartSchema,
  cartSchema,
  setQuantitySchema,
  type AddToCart,
  type Cart,
  type SetQuantity,
} from '@el-marchi/contracts';
import { Controller, Delete, Get, Patch, Post } from '@nestjs/common';
import { Public, Require } from '../../platform/auth/access.js';
import { CurrentUser, MaybeUser } from '../../platform/auth/current-user.js';
import { CartCookie, SessionCookie } from '../../platform/auth/session-cookie.js';
import { Returns } from '../../platform/http/response.js';
import { IdParam, ValidBody } from '../../platform/http/validation.js';
import { RequestLocale } from '../../platform/i18n/request-locale.js';
import { CartService } from './cart.service.js';

const FOR_GUESTS_TOO = { knowsUser: true };

/** Each route answers with the whole cart: a change of one line changes the sums. */
@Controller('cart')
export class CartController {
  constructor(private readonly cart: CartService) {}

  @Get()
  @Public(FOR_GUESTS_TOO)
  @Returns(cartSchema)
  read(
    @MaybeUser() user: CurrentUser | undefined,
    @CartCookie() cookie: SessionCookie,
    @RequestLocale() locale: string,
  ): Promise<Cart> {
    return this.cart.read({ user, cookie, locale });
  }

  @Post('lines')
  @Public(FOR_GUESTS_TOO)
  @Returns(cartSchema)
  add(
    @ValidBody(addToCartSchema) body: AddToCart,
    @MaybeUser() user: CurrentUser | undefined,
    @CartCookie() cookie: SessionCookie,
    @RequestLocale() locale: string,
  ): Promise<Cart> {
    return this.cart.add({ user, cookie, locale }, body);
  }

  @Patch('lines/:productId')
  @Public(FOR_GUESTS_TOO)
  @Returns(cartSchema)
  set(
    @IdParam('productId') productId: string,
    @ValidBody(setQuantitySchema) { quantity }: SetQuantity,
    @MaybeUser() user: CurrentUser | undefined,
    @CartCookie() cookie: SessionCookie,
    @RequestLocale() locale: string,
  ): Promise<Cart> {
    return this.cart.set({ user, cookie, locale }, productId, quantity);
  }

  @Delete('lines/:productId')
  @Public(FOR_GUESTS_TOO)
  @Returns(cartSchema)
  remove(
    @IdParam('productId') productId: string,
    @MaybeUser() user: CurrentUser | undefined,
    @CartCookie() cookie: SessionCookie,
    @RequestLocale() locale: string,
  ): Promise<Cart> {
    return this.cart.remove({ user, cookie, locale }, productId);
  }

  @Delete()
  @Public(FOR_GUESTS_TOO)
  @Returns(cartSchema)
  empty(
    @MaybeUser() user: CurrentUser | undefined,
    @CartCookie() cookie: SessionCookie,
    @RequestLocale() locale: string,
  ): Promise<Cart> {
    return this.cart.remove({ user, cookie, locale });
  }

  @Post('merge')
  @Require('update', 'Account')
  @Returns(cartSchema)
  merge(
    @CurrentUser() user: CurrentUser,
    @CartCookie() cookie: SessionCookie,
    @RequestLocale() locale: string,
  ): Promise<Cart> {
    return this.cart.merge(user, cookie, locale);
  }
}

import { accountExportSchema, type AccountExport } from '@el-marchi/contracts';
import { Controller, Get } from '@nestjs/common';
import { Require } from '../../platform/auth/access.js';
import { CurrentUser } from '../../platform/auth/current-user.js';
import { CartCookie, SessionCookie } from '../../platform/auth/session-cookie.js';
import { Returns } from '../../platform/http/response.js';
import { RequestLocale } from '../../platform/i18n/request-locale.js';
import { CartService } from '../cart/index.js';
import { AccountService, AuthEventsService, SessionsService } from '../identity/index.js';
import { AddressesService, OrdersService } from '../orders/index.js';

const EVERYTHING = { page: 1, pageSize: 10_000 };

@Controller('me')
export class PrivacyController {
  constructor(
    private readonly accounts: AccountService,
    private readonly sessions: SessionsService,
    private readonly events: AuthEventsService,
    private readonly cart: CartService,
    private readonly addresses: AddressesService,
    private readonly orders: OrdersService,
  ) {}

  @Get('export')
  @Require('read', 'Account')
  @Returns(accountExportSchema)
  async export(
    @CurrentUser() user: CurrentUser,
    @CartCookie() cookie: SessionCookie,
    @RequestLocale() locale: string,
  ): Promise<AccountExport> {
    const [account, sessions, activity, cart, addresses, orders] = await Promise.all([
      this.accounts.export(user.id),
      this.sessions.export(user),
      this.events.activityOf(user.id, EVERYTHING),
      this.cart.read({ user, cookie, locale }),
      this.addresses.list(user.id, EVERYTHING),
      this.orders.export(user.id),
    ]);
    return {
      exportedAt: new Date().toISOString(),
      account,
      sessions,
      activity: activity.items,
      cart,
      addresses: addresses.items,
      orders,
    };
  }
}

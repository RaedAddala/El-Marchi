import {
  accountSchema,
  activitySchema,
  changeEmailSchema,
  changeTwoFactorSchema,
  pageQuerySchema,
  pageSchema,
  sessionSchema,
  updateAccountSchema,
  type Account,
  type Activity,
  type ChangeEmail,
  type ChangeTwoFactor,
  type Page,
  type PageQuery,
  type Session,
  type UpdateAccount,
} from '@el-marchi/contracts';
import { Controller, Get, Patch, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { RecentAuth, Require } from '../../../platform/auth/access.js';
import { Client, type ClientInfo } from '../../../platform/auth/client.js';
import { CurrentUser } from '../../../platform/auth/current-user.js';
import { Cookie, SessionCookie } from '../../../platform/auth/session-cookie.js';
import { resource } from '../../../platform/http/resource.js';
import { Returns, ReturnsNothing } from '../../../platform/http/response.js';
import { ValidBody, ValidQuery } from '../../../platform/http/validation.js';
import { AccountService } from './account.service.js';
import { AuthEventsService } from '../events/auth-events.service.js';
import { EmailService } from '../auth/email.service.js';
import { MAIL_REQUESTS } from '../auth/request-limits.js';
import { SessionsService } from '../sessions/sessions.service.js';
import { TwoFactorService } from '../two-factor/two-factor.service.js';
import { UsersService } from './users.service.js';

@Controller('me')
export class MeController {
  constructor(
    private readonly accounts: AccountService,
    private readonly events: AuthEventsService,
    private readonly email: EmailService,
    private readonly twoFactor: TwoFactorService,
    private readonly users: UsersService,
  ) {}

  @Get()
  @Require('read', 'Account')
  @Returns(accountSchema)
  read(@CurrentUser() user: CurrentUser): Promise<Account> {
    return this.accounts.read(user.id);
  }

  @Patch()
  @Require('update', 'Account')
  @Returns(accountSchema)
  update(
    @CurrentUser() user: CurrentUser,
    @ValidBody(updateAccountSchema) body: UpdateAccount,
  ): Promise<Account> {
    return this.accounts.update(user.id, body);
  }

  @Post('delete')
  @Require('delete', 'Account')
  @RecentAuth()
  @ReturnsNothing()
  async delete(@CurrentUser() user: CurrentUser, @Cookie() cookie: SessionCookie): Promise<void> {
    await this.users.delete(user.id);
    cookie.clear();
  }

  @Post('email')
  @Require('update', 'Account')
  @RecentAuth()
  @Throttle(MAIL_REQUESTS)
  @ReturnsNothing()
  async requestEmailChange(
    @CurrentUser() user: CurrentUser,
    @ValidBody(changeEmailSchema) body: ChangeEmail,
  ): Promise<void> {
    await this.email.askToChange(user, body);
  }

  @Post('email/verification')
  @Require('update', 'Account')
  @ReturnsNothing()
  async requestEmailVerification(@CurrentUser() user: CurrentUser): Promise<void> {
    await this.email.askToVerify(user);
  }

  @Post('two-factor')
  @Require('update', 'Account')
  @RecentAuth()
  @Returns(accountSchema)
  async changeTwoFactor(
    @CurrentUser() user: CurrentUser,
    @ValidBody(changeTwoFactorSchema) body: ChangeTwoFactor,
    @Client() client: ClientInfo,
  ): Promise<Account> {
    await this.twoFactor.change(user, body, client);
    return this.accounts.read(user.id);
  }

  @Get('activity')
  @Require('read', 'Account')
  @Returns(pageSchema(activitySchema))
  activity(
    @CurrentUser() user: CurrentUser,
    @ValidQuery(pageQuerySchema) query: PageQuery,
  ): Promise<Page<Activity>> {
    return this.events.activityOf(user.id, query);
  }
}

const sessions = resource({ path: 'me/sessions', schema: sessionSchema });

@Controller(sessions.path)
export class MySessionsController {
  constructor(private readonly sessions: SessionsService) {}

  @sessions.List({ query: pageQuerySchema })
  @Require('read', 'Account')
  list(query: PageQuery, @CurrentUser() user: CurrentUser): Promise<Page<Session>> {
    return this.sessions.list(user, query);
  }

  @sessions.Delete()
  @Require('update', 'Account')
  async remove(
    id: string,
    @CurrentUser() user: CurrentUser,
    @Client() client: ClientInfo,
  ): Promise<void> {
    await this.sessions.revoke(user, id, client);
  }
}

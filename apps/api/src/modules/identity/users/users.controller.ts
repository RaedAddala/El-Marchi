import {
  authEventSchema,
  listAuthEventsQuerySchema,
  listUsersQuerySchema,
  resetUserPasswordSchema,
  updateUserSchema,
  userSchema,
  userSummarySchema,
  type AuthEvent,
  type ListAuthEventsQuery,
  type ListUsersQuery,
  type Page,
  type ResetUserPassword,
  type UpdateUser,
  type User,
  type UserSummary,
} from '@el-marchi/contracts';
import { Controller, Post } from '@nestjs/common';
import { RecentAuth, Require } from '../../../platform/auth/access.js';
import { Client, type ClientInfo } from '../../../platform/auth/client.js';
import { CurrentUser } from '../../../platform/auth/current-user.js';
import { resource } from '../../../platform/http/resource.js';
import { ReturnsNothing } from '../../../platform/http/response.js';
import { IdParam, ValidBody } from '../../../platform/http/validation.js';
import { AuthEventsService } from '../events/auth-events.service.js';
import { UsersService } from './users.service.js';

const users = resource({ path: 'users', schema: userSchema });

@Controller(users.path)
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @users.List({ query: listUsersQuerySchema, item: userSummarySchema })
  @Require('read', 'User')
  list(query: ListUsersQuery): Promise<Page<UserSummary>> {
    return this.users.list(query);
  }

  @users.Read()
  @Require('read', 'User')
  read(id: string): Promise<User> {
    return this.users.read(id);
  }

  @users.Update({ body: updateUserSchema })
  @Require('update', 'User')
  @RecentAuth()
  update(
    id: string,
    body: UpdateUser,
    @CurrentUser() actor: CurrentUser,
    @Client() client: ClientInfo,
  ): Promise<User> {
    return this.users.update(id, body, { actor, client });
  }

  @users.Action('disable')
  @Require('update', 'User')
  @RecentAuth()
  disable(
    id: string,
    @CurrentUser() actor: CurrentUser,
    @Client() client: ClientInfo,
  ): Promise<User> {
    return this.users.disable(id, { actor, client });
  }

  @users.Action('enable')
  @Require('update', 'User')
  @RecentAuth()
  enable(
    id: string,
    @CurrentUser() actor: CurrentUser,
    @Client() client: ClientInfo,
  ): Promise<User> {
    return this.users.enable(id, { actor, client });
  }

  @Post(':id/reset-password')
  @Require('update', 'User')
  @RecentAuth()
  @ReturnsNothing()
  async resetPassword(
    @IdParam() id: string,
    @ValidBody(resetUserPasswordSchema) body: ResetUserPassword,
    @CurrentUser() actor: CurrentUser,
    @Client() client: ClientInfo,
  ): Promise<void> {
    await this.users.resetPassword(id, body, { actor, client });
  }
}

const authEvents = resource({ path: 'auth-events', schema: authEventSchema });

@Controller(authEvents.path)
export class AuthEventsController {
  constructor(private readonly events: AuthEventsService) {}

  @authEvents.List({ query: listAuthEventsQuerySchema })
  @Require('read', 'AuthEvent')
  list(query: ListAuthEventsQuery): Promise<Page<AuthEvent>> {
    return this.events.list(query);
  }
}

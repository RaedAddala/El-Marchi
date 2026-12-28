import {
  IDENTITY_PROBLEM_CODES,
  PROBLEM_CODES,
  type AuthEventType,
  type ListUsersQuery,
  type Page,
  type ResetUserPassword,
  type Role,
  type UpdateUser,
  type User,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import type { ClientInfo } from '../../../platform/auth/client.js';
import type { CurrentUser } from '../../../platform/auth/current-user.js';
import { InjectConfig, type Config } from '../../../platform/config/config.js';
import { Db } from '../../../platform/db/db.js';
import { databaseFailure, PG_ERROR } from '../../../platform/db/errors.js';
import { toPage } from '../../../platform/db/listing.js';
import { ProblemException } from '../../../platform/http/problem.js';
import { AccountMailService } from '../auth/account-mail.service.js';
import { blankEventsOf } from '../events/auth-events.queries.js';
import { AuthEventsService } from '../events/auth-events.service.js';
import { deleteEmailTokensOf } from '../auth/email-tokens.queries.js';
import { refuseEmailInPassword } from '../auth/password-policy.js';
import { Passwords } from '../auth/passwords.js';
import { SessionsService } from '../sessions/sessions.service.js';
import {
  countOtherAdministrators,
  deleteUser,
  findUser,
  findUserByEmail,
  insertUser,
  lockAdministrators,
  moveStatus,
  replacePassword,
  replaceRoles,
  selectUserPage,
  updateUser,
  type UserRow,
  selectNames,
} from './users.queries.js';

interface StaffAction {
  readonly actor: CurrentUser;
  readonly client: ClientInfo;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly db: Db,
    private readonly sessions: SessionsService,
    private readonly passwords: Passwords,
    private readonly events: AuthEventsService,
    private readonly mail: AccountMailService,
    @InjectConfig() private readonly config: Config,
  ) {}

  async list(query: ListUsersQuery): Promise<Page<User>> {
    const { rows, total } = await selectUserPage(this.db.tx, query);
    return toPage(rows.map(toUser), { total }, query);
  }

  async readNames(
    ids: readonly string[],
  ): Promise<ReadonlyMap<string, { readonly name: string; readonly email: string }>> {
    const rows = await selectNames(this.db.tx, ids);
    return new Map(rows.map(({ id, name, email }) => [id, { name, email }]));
  }

  async read(id: string): Promise<User> {
    return toUser(await this.find(id));
  }

  async update(id: string, { roles }: UpdateUser, action: StaffAction): Promise<User> {
    return this.change(id, 'roles_changed', action, async (user) => {
      await this.keepAnAdministrator(user, action, { roles, status: user.status });
      await replaceRoles(this.db.tx, id, roles);
      await updateUser(this.db.tx, id, {});
      await this.sessions.applyRoles(id, roles);
    });
  }

  /** False when there is nobody to give it to. */
  async giveRole(id: string, role: Role, action: StaffAction): Promise<boolean> {
    const user = await findUser(this.db.tx, id);
    if (user?.status !== 'active') return false;
    if (!user.roles.includes(role)) {
      await this.update(id, { roles: [...user.roles, role] }, action);
    }
    return true;
  }

  async disable(id: string, action: StaffAction): Promise<User> {
    return this.change(id, 'account_disabled', action, async (user) => {
      await this.keepAnAdministrator(user, action, { roles: user.roles, status: 'disabled' });
      await this.move(id, 'active', 'disabled');
      await this.sessions.endAllOf(id);
      await deleteEmailTokensOf(this.db.tx, id);
    });
  }

  async enable(id: string, action: StaffAction): Promise<User> {
    return this.change(id, 'account_enabled', action, () => this.move(id, 'disabled', 'active'));
  }

  async resetPassword(id: string, body: ResetUserPassword, action: StaffAction): Promise<User> {
    const { email } = await this.find(id);
    refuseEmailInPassword(body.newPassword, email, 'newPassword');
    const passwordHash = await this.passwords.hash(body.newPassword);
    return this.change(id, 'password_reset', action, async (user) => {
      await replacePassword(this.db.tx, id, passwordHash);
      await this.sessions.endAllOf(id);
      // Not from where: that is the administrator's address, and none of the person's business.
      await this.mail.notify('password_changed', user, { address: null, userAgent: null });
    });
  }

  /** By the person themselves, and for good. */
  async delete(id: string): Promise<void> {
    try {
      await this.db.transaction(async () => {
        await lockAdministrators(this.db.tx);
        const user = await this.find(id);
        const isLast =
          user.roles.includes('admin') && (await countOtherAdministrators(this.db.tx, id)) === 0;
        if (isLast) throw new ProblemException(409, IDENTITY_PROBLEM_CODES.lastAdmin);
        await blankEventsOf(this.db.tx, id);
        await this.mail.sayGoodbye(user);
        await deleteUser(this.db.tx, id);
      });
    } catch (error) {
      // Nothing else holds on to an account.
      if (databaseFailure(error)?.code !== PG_ERROR.restrictViolation) throw error;
      throw new ProblemException(409, IDENTITY_PROBLEM_CODES.ownsShop);
    }
  }

  /**
   * Fails for an account that is no administrator: whoever signed up with that address first
   * must not be handed the store.
   */
  async createFirstAdministrator(email: string, password: string): Promise<'created' | 'exists'> {
    refuseEmailInPassword(password, email, 'password');
    const passwordHash = await this.passwords.hash(password);
    return this.db.transaction(async () => {
      const id = await insertUser(this.db.tx, {
        email,
        name: 'Administrator',
        locale: this.config.store.defaultLocale,
        passwordHash,
        roles: ['admin'],
      });
      if (id !== undefined) {
        await this.events.record({
          type: 'signed_up',
          userId: id,
          client: { address: null, userAgent: null },
        });
        return 'created';
      }
      const existing = await findUserByEmail(this.db.tx, email);
      if (existing?.roles.includes('admin')) return 'exists';
      throw new Error('An account with this email address exists and is not an administrator.');
    });
  }

  private async change(
    id: string,
    type: AuthEventType,
    { actor, client }: StaffAction,
    work: (user: UserRow) => Promise<void>,
  ): Promise<User> {
    return this.db.transaction(async () => {
      await lockAdministrators(this.db.tx);
      await work(await this.find(id));
      await this.events.record({ type, userId: id, actorId: actor.id, client });
      return this.read(id);
    });
  }

  private async keepAnAdministrator(
    user: UserRow,
    { actor }: StaffAction,
    after: Pick<UserRow, 'roles' | 'status'>,
  ): Promise<void> {
    const administers = ({ roles, status }: typeof after): boolean =>
      status === 'active' && roles.includes('admin');
    if (!administers(user) || administers(after)) return;
    if (actor.id === user.id) throw new ProblemException(409, IDENTITY_PROBLEM_CODES.ownAccount);
    if ((await countOtherAdministrators(this.db.tx, user.id)) === 0) {
      throw new ProblemException(409, IDENTITY_PROBLEM_CODES.lastAdmin);
    }
  }

  private async move(id: string, from: UserRow['status'], to: UserRow['status']): Promise<void> {
    if (await moveStatus(this.db.tx, id, from, to)) return;
    throw new ProblemException(409, IDENTITY_PROBLEM_CODES.invalidTransition);
  }

  private async find(id: string): Promise<UserRow> {
    const user = await findUser(this.db.tx, id);
    if (!user) throw new ProblemException(404, PROBLEM_CODES.notFound);
    return user;
  }
}

function toUser(user: UserRow): User {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone,
    locale: user.locale,
    roles: user.roles,
    status: user.status,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

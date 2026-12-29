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
  type UserSummary,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import type { ClientInfo } from '../../../platform/auth/client.js';
import type { CurrentUser } from '../../../platform/auth/current-user.js';
import { InjectConfig, type Config } from '../../../platform/config/config.js';
import { Db } from '../../../platform/db/db.js';
import { databaseFailure, PG_ERROR } from '../../../platform/db/errors.js';
import { toPage } from '../../../platform/db/listing.js';
import { notFound, refused } from '../../../platform/http/problem.js';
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
  type PersonFields,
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

  async list(query: ListUsersQuery): Promise<Page<UserSummary>> {
    const { rows, total } = await selectUserPage(this.db.tx, query);
    const items = rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
    return toPage(items, { total }, query);
  }

  async readNames(
    ids: readonly string[],
  ): Promise<ReadonlyMap<string, { readonly name: string; readonly email: string }>> {
    const rows = await selectNames(this.db.tx, ids);
    return new Map(rows.map(({ id, name, email }) => [id, { name, email }]));
  }

  async read(id: string): Promise<User> {
    return this.find(id, 'id', 'email', 'name', 'phone', 'roles', 'status');
  }

  async update(id: string, { roles }: UpdateUser, action: StaffAction): Promise<User> {
    await this.setRoles(id, roles, action);
    return this.read(id);
  }

  private async setRoles(id: string, roles: readonly Role[], action: StaffAction): Promise<void> {
    await this.change(id, 'roles_changed', action, async () => {
      const user = await this.find(id, 'roles', 'status');
      await this.keepAnAdministrator(id, user, action, { roles: [...roles], status: user.status });
      await replaceRoles(this.db.tx, id, roles);
      await this.sessions.applyRoles(id, roles);
    });
  }

  async giveRole(id: string, role: Role, action: StaffAction): Promise<boolean> {
    const user = await findUser(this.db.tx, id, 'status', 'roles');
    if (user?.status !== 'active') return false;
    if (!user.roles.includes(role)) {
      await this.setRoles(id, [...user.roles, role], action);
    }
    return true;
  }

  async disable(id: string, action: StaffAction): Promise<User> {
    await this.change(id, 'account_disabled', action, async () => {
      const user = await this.find(id, 'roles', 'status');
      await this.keepAnAdministrator(id, user, action, { roles: user.roles, status: 'disabled' });
      await this.move(id, 'active', 'disabled');
      await this.sessions.endAllOf(id);
      await deleteEmailTokensOf(this.db.tx, id);
    });
    return this.read(id);
  }

  async enable(id: string, action: StaffAction): Promise<User> {
    await this.change(id, 'account_enabled', action, async () => {
      await this.find(id, 'id');
      await this.move(id, 'disabled', 'active');
    });
    return this.read(id);
  }

  async resetPassword(id: string, body: ResetUserPassword, action: StaffAction): Promise<void> {
    const { email } = await this.find(id, 'email');
    refuseEmailInPassword(body.newPassword, email, 'newPassword');
    const passwordHash = await this.passwords.hash(body.newPassword);
    await this.change(id, 'password_reset', action, async () => {
      const user = await this.find(id, 'id', 'email');
      await replacePassword(this.db.tx, id, passwordHash);
      await this.sessions.endAllOf(id);
      // Without the address, which is the administrator's.
      await this.mail.notify('password_changed', user, { address: null, userAgent: null });
    });
  }

  async delete(id: string): Promise<void> {
    try {
      await this.db.transaction(async () => {
        await lockAdministrators(this.db.tx);
        const user = await this.find(id, 'email', 'name', 'locale', 'roles');
        const isLast =
          user.roles.includes('admin') && (await countOtherAdministrators(this.db.tx, id)) === 0;
        if (isLast) throw refused(IDENTITY_PROBLEM_CODES.lastAdmin);
        await blankEventsOf(this.db.tx, id);
        await this.mail.sayGoodbye(user);
        await deleteUser(this.db.tx, id);
      });
    } catch (error) {
      if (databaseFailure(error)?.code !== PG_ERROR.restrictViolation) throw error;
      throw refused(IDENTITY_PROBLEM_CODES.ownsShop);
    }
  }

  /** Fails for an existing customer: whoever took the address first must not get the store. */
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
      const existing = await findUserByEmail(this.db.tx, email, 'roles');
      if (existing?.roles.includes('admin')) return 'exists';
      throw new Error('An account with this email address exists and is not an administrator.');
    });
  }

  private async change(
    id: string,
    type: AuthEventType,
    { actor, client }: StaffAction,
    work: () => Promise<void>,
  ): Promise<void> {
    await this.db.transaction(async () => {
      await lockAdministrators(this.db.tx);
      await work();
      await this.events.record({ type, userId: id, actorId: actor.id, client });
    });
  }

  private async keepAnAdministrator(
    id: string,
    user: Pick<UserRow, 'roles' | 'status'>,
    { actor }: StaffAction,
    after: Pick<UserRow, 'roles' | 'status'>,
  ): Promise<void> {
    const administers = ({ roles, status }: typeof after): boolean =>
      status === 'active' && roles.includes('admin');
    if (!administers(user) || administers(after)) return;
    if (actor.id === id) throw refused(IDENTITY_PROBLEM_CODES.ownAccount);
    if ((await countOtherAdministrators(this.db.tx, id)) === 0) {
      throw refused(IDENTITY_PROBLEM_CODES.lastAdmin);
    }
  }

  private async move(id: string, from: UserRow['status'], to: UserRow['status']): Promise<void> {
    if (await moveStatus(this.db.tx, id, from, to)) return;
    throw refused(PROBLEM_CODES.invalidTransition);
  }

  private async find<Named extends PersonFields>(id: string, ...names: Named) {
    const user = await findUser(this.db.tx, id, ...names);
    if (!user) throw notFound();
    return user;
  }
}

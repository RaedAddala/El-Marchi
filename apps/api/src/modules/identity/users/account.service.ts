import {
  PROBLEM_CODES,
  type Account,
  type AccountExport,
  type UpdateAccount,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import { InjectConfig, type Config } from '../../../platform/config/config.js';
import { Db } from '../../../platform/db/db.js';
import { notFound, ProblemException } from '../../../platform/http/problem.js';
import { TwoFactorService } from '../two-factor/two-factor.service.js';
import { ACCOUNT, findUser, updateUser, type AccountRow, type UserRow } from './users.queries.js';

@Injectable()
export class AccountService {
  constructor(
    private readonly db: Db,
    private readonly twoFactor: TwoFactorService,
    @InjectConfig() private readonly config: Config,
  ) {}

  async read(id: string): Promise<Account> {
    return this.answer(await findUser(this.db.tx, id, ...ACCOUNT, 'twoFactorEnabled'));
  }

  async addresseeOf(id: string): Promise<{ email: string; name: string }> {
    const user = await findUser(this.db.tx, id, 'email', 'name');
    if (!user) throw notFound();
    return user;
  }

  async export(id: string): Promise<AccountExport['account']> {
    const user = await findUser(this.db.tx, id, ...ACCOUNT, 'twoFactorEnabled', 'createdAt');
    if (!user) throw notFound();
    return { ...(await this.answer(user)), createdAt: user.createdAt.toISOString() };
  }

  describe(user: AccountRow, twoFactorEnabled: boolean): Account {
    return {
      id: user.id,
      email: user.email,
      emailVerified: this.config.mail === undefined || user.emailVerifiedAt !== null,
      twoFactorEnabled,
      name: user.name,
      phone: user.phone,
      birthDate: user.birthDate,
      locale: user.locale,
      roles: user.roles,
    };
  }

  async update(id: string, change: UpdateAccount): Promise<Account> {
    if (change.locale !== undefined && !this.config.store.locales.includes(change.locale)) {
      throw new ProblemException(400, PROBLEM_CODES.validationFailed, {
        errors: [{ path: 'locale', in: 'body', code: 'invalid_value' }],
      });
    }
    await updateUser(this.db.tx, id, change);
    return this.read(id);
  }

  private async answer(
    user: (AccountRow & Pick<UserRow, 'twoFactorEnabled'>) | undefined,
  ): Promise<Account> {
    if (!user) throw notFound();
    return this.describe(user, await this.twoFactor.isAskedOf(user));
  }
}

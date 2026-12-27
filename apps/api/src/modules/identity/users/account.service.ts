import { PROBLEM_CODES, type Account, type UpdateAccount } from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import { InjectConfig, type Config } from '../../../platform/config/config.js';
import { Db } from '../../../platform/db/db.js';
import { ProblemException } from '../../../platform/http/problem.js';
import { TwoFactorService } from '../two-factor/two-factor.service.js';
import { findUser, updateUser, type UserRow } from './users.queries.js';

@Injectable()
export class AccountService {
  constructor(
    private readonly db: Db,
    private readonly twoFactor: TwoFactorService,
    @InjectConfig() private readonly config: Config,
  ) {}

  async read(id: string): Promise<Account> {
    return this.answer(await findUser(this.db.tx, id));
  }

  describe(user: UserRow, twoFactorEnabled: boolean): Account {
    return {
      id: user.id,
      email: user.email,
      // Without mail nobody can show it, and nothing depends on it.
      emailVerified: this.config.mail === undefined || user.emailVerifiedAt !== null,
      twoFactorEnabled,
      name: user.name,
      phone: user.phone,
      birthDate: user.birthDate,
      locale: user.locale,
      roles: user.roles,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    };
  }

  async update(id: string, change: UpdateAccount): Promise<Account> {
    if (change.locale !== undefined && !this.config.store.locales.includes(change.locale)) {
      throw new ProblemException(400, PROBLEM_CODES.validationFailed, {
        errors: [{ path: 'locale', in: 'body', code: 'invalid_value' }],
      });
    }
    return this.answer(await updateUser(this.db.tx, id, change));
  }

  private async answer(user: UserRow | undefined): Promise<Account> {
    if (!user) throw new ProblemException(404, PROBLEM_CODES.notFound);
    return this.describe(user, await this.twoFactor.isAskedOf(user));
  }
}

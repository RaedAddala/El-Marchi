import {
  IDENTITY_PROBLEM_CODES,
  type RequestPasswordReset,
  type ResetPassword,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import type { ClientInfo } from '../../../platform/auth/client.js';
import { Db } from '../../../platform/db/db.js';
import { ProblemException } from '../../../platform/http/problem.js';
import { AccountMailService } from './account-mail.service.js';
import { AuthEventsService } from '../events/auth-events.service.js';
import { findEmailToken, takeEmailToken } from './email-tokens.queries.js';
import { mailDisabled } from './email.service.js';
import { refuseEmailInPassword } from './password-policy.js';
import { Passwords } from './passwords.js';
import { hashToken } from '../../../platform/auth/tokens.js';
import { SessionsService } from '../sessions/sessions.service.js';
import { findUser, markEmailVerified, replacePassword } from '../users/users.queries.js';

const invalidToken = (): ProblemException =>
  new ProblemException(400, IDENTITY_PROBLEM_CODES.invalidToken);

@Injectable()
export class PasswordResetService {
  constructor(
    private readonly db: Db,
    private readonly mail: AccountMailService,
    private readonly passwords: Passwords,
    private readonly sessions: SessionsService,
    private readonly events: AuthEventsService,
  ) {}

  /** Answers the same way, after the same work, whether or not the address has an account. */
  async ask({ email }: RequestPasswordReset): Promise<void> {
    if (!this.mail.isEnabled) throw mailDisabled();
    await this.mail.sendPasswordReset(email);
  }

  /** Sets the new password and signs the person out everywhere. The link is used up only when that worked. */
  async reset({ token, newPassword }: ResetPassword, client: ClientInfo): Promise<void> {
    const tokenHash = hashToken(token);
    const found = await findEmailToken(this.db.tx, tokenHash);
    if (found?.purpose !== 'reset_password') throw invalidToken();
    refuseEmailInPassword(newPassword, found.email, 'newPassword');
    const passwordHash = await this.passwords.hash(newPassword);

    await this.db.transaction(async () => {
      const taken = await takeEmailToken(this.db.tx, tokenHash);
      const user = taken && (await findUser(this.db.tx, taken.userId));
      if (!taken || user?.status !== 'active' || user.email !== taken.email) throw invalidToken();
      await replacePassword(this.db.tx, user.id, passwordHash);
      await this.sessions.endAllOf(user.id);
      // The link came by mail, so whoever used it reads that address.
      await markEmailVerified(this.db.tx, user.id);
      await this.events.record({ type: 'password_reset', userId: user.id, client });
      await this.mail.notify('password_changed', user, client);
    });
  }
}

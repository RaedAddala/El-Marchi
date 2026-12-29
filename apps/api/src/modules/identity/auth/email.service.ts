import {
  IDENTITY_PROBLEM_CODES,
  type ChangeEmail,
  type ConfirmEmail,
  type RequestPasswordReset,
  type ResetPassword,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import type { ClientInfo } from '../../../platform/auth/client.js';
import type { CurrentUser } from '../../../platform/auth/current-user.js';
import { hashToken } from '../../../platform/auth/tokens.js';
import { Db } from '../../../platform/db/db.js';
import { ProblemException, refused } from '../../../platform/http/problem.js';
import { AuthEventsService } from '../events/auth-events.service.js';
import { SessionsService } from '../sessions/sessions.service.js';
import {
  changeUserEmail,
  findUser,
  markEmailVerified,
  replacePassword,
  type UserRow,
} from '../users/users.queries.js';
import { AccountMailService } from './account-mail.service.js';
import { deleteEmailTokensOf, findEmailToken, takeEmailToken } from './email-tokens.queries.js';
import { refuseEmailInPassword } from './password-policy.js';
import { Passwords } from './passwords.js';

const invalidToken = (): ProblemException =>
  new ProblemException(400, IDENTITY_PROBLEM_CODES.invalidToken);

export const mailDisabled = (): ProblemException => refused(IDENTITY_PROBLEM_CODES.mailDisabled);

type Owner = Pick<UserRow, 'id' | 'email'>;

@Injectable()
export class EmailService {
  constructor(
    private readonly db: Db,
    private readonly mail: AccountMailService,
    private readonly events: AuthEventsService,
    private readonly passwords: Passwords,
    private readonly sessions: SessionsService,
  ) {}

  async askToVerify(user: CurrentUser): Promise<void> {
    if (!this.mail.isEnabled) throw mailDisabled();
    await this.mail.askToVerify(user.id);
  }

  /** An address that has an account gets the same answer, and its owner a mail. */
  async askToChange(user: CurrentUser, { newEmail }: ChangeEmail): Promise<void> {
    if (!this.mail.isEnabled) throw mailDisabled();
    await this.db.transaction(async () => {
      await deleteEmailTokensOf(this.db.tx, user.id, 'change_email');
      await this.mail.askToConfirmNewEmail(user.id, newEmail);
    });
  }

  /** Same answer and same work whether or not the address has an account. */
  async askPasswordReset({ email }: RequestPasswordReset): Promise<void> {
    if (!this.mail.isEnabled) throw mailDisabled();
    await this.mail.sendPasswordReset(email);
  }

  async confirm({ token }: ConfirmEmail, client: ClientInfo): Promise<void> {
    await this.db.transaction(async () => {
      const taken = await takeEmailToken(this.db.tx, hashToken(token));
      const user = taken && (await findUser(this.db.tx, taken.userId, 'id', 'email', 'status'));
      if (!taken || user?.status !== 'active') throw invalidToken();
      if (taken.purpose === 'verify_email') await this.verify(user, taken.email, client);
      else if (taken.purpose === 'change_email') await this.change(user, taken.email, client);
      else throw invalidToken();
    });
  }

  async resetPassword({ token, newPassword }: ResetPassword, client: ClientInfo): Promise<void> {
    const tokenHash = hashToken(token);
    const found = await findEmailToken(this.db.tx, tokenHash);
    if (found?.purpose !== 'reset_password') throw invalidToken();
    refuseEmailInPassword(newPassword, found.email, 'newPassword');
    const passwordHash = await this.passwords.hash(newPassword);

    await this.db.transaction(async () => {
      const taken = await takeEmailToken(this.db.tx, tokenHash, 'reset_password');
      const user = taken && (await findUser(this.db.tx, taken.userId, 'id', 'email', 'status'));
      if (!taken || user?.status !== 'active' || user.email !== taken.email) throw invalidToken();
      await replacePassword(this.db.tx, user.id, passwordHash);
      await this.sessions.endAllOf(user.id);
      await markEmailVerified(this.db.tx, user.id);
      await this.events.record({ type: 'password_reset', userId: user.id, client });
      await this.mail.notify('password_changed', user, client);
    });
  }

  private async verify(user: Owner, email: string, client: ClientInfo): Promise<void> {
    if (user.email !== email) throw invalidToken();
    await markEmailVerified(this.db.tx, user.id);
    await deleteEmailTokensOf(this.db.tx, user.id, 'verify_email');
    await this.events.record({ type: 'email_confirmed', userId: user.id, client });
  }

  private async change(user: Owner, newEmail: string, client: ClientInfo): Promise<void> {
    if (!(await changeUserEmail(this.db.tx, user.id, newEmail))) {
      throw refused(IDENTITY_PROBLEM_CODES.emailTaken);
    }
    await deleteEmailTokensOf(this.db.tx, user.id);
    await this.events.record({ type: 'email_changed', userId: user.id, client });
    await this.mail.notify('email_changed', user, client);
  }
}

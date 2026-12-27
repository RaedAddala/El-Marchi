import { IDENTITY_PROBLEM_CODES, type ChangeEmail, type ConfirmEmail } from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import type { ClientInfo } from '../../../platform/auth/client.js';
import type { CurrentUser } from '../../../platform/auth/current-user.js';
import { Db } from '../../../platform/db/db.js';
import { ProblemException } from '../../../platform/http/problem.js';
import { AccountMailService } from './account-mail.service.js';
import { AuthEventsService } from '../events/auth-events.service.js';
import { deleteEmailTokensOf, takeEmailToken, type EmailToken } from './email-tokens.queries.js';
import { hashToken } from '../../../platform/auth/tokens.js';
import {
  changeUserEmail,
  findUser,
  markEmailVerified,
  type UserRow,
} from '../users/users.queries.js';

const invalidToken = (): ProblemException =>
  new ProblemException(400, IDENTITY_PROBLEM_CODES.invalidToken);

export const mailDisabled = (): ProblemException =>
  new ProblemException(409, IDENTITY_PROBLEM_CODES.mailDisabled);

@Injectable()
export class EmailService {
  constructor(
    private readonly db: Db,
    private readonly mail: AccountMailService,
    private readonly events: AuthEventsService,
  ) {}

  async askToVerify(user: CurrentUser): Promise<void> {
    if (!this.mail.isEnabled) throw mailDisabled();
    await this.mail.askToVerify(user.id);
  }

  /** An address that has an account already gets the same answer, and its owner a mail. */
  async askToChange(user: CurrentUser, { newEmail }: ChangeEmail): Promise<void> {
    if (!this.mail.isEnabled) throw mailDisabled();
    await this.db.transaction(async () => {
      await deleteEmailTokensOf(this.db.tx, user.id, 'change_email');
      await this.mail.askToConfirmNewEmail(user.id, newEmail);
    });
  }

  async confirm({ token }: ConfirmEmail, client: ClientInfo): Promise<void> {
    await this.db.transaction(async () => {
      const taken = await takeEmailToken(this.db.tx, hashToken(token));
      const user = taken && (await findUser(this.db.tx, taken.userId));
      if (!taken || user?.status !== 'active') throw invalidToken();
      if (taken.purpose === 'verify_email') await this.verify(user, taken, client);
      else if (taken.purpose === 'change_email') await this.change(user, taken, client);
      else throw invalidToken();
    });
  }

  private async verify(user: UserRow, token: EmailToken, client: ClientInfo): Promise<void> {
    if (user.email !== token.email) throw invalidToken();
    await markEmailVerified(this.db.tx, user.id);
    await deleteEmailTokensOf(this.db.tx, user.id, 'verify_email');
    await this.events.record({ type: 'email_confirmed', userId: user.id, client });
  }

  private async change(user: UserRow, token: EmailToken, client: ClientInfo): Promise<void> {
    if (!(await changeUserEmail(this.db.tx, user.id, token.email))) {
      // Someone took the address since. Whoever holds this link owns it, so it tells them nothing new.
      throw new ProblemException(409, IDENTITY_PROBLEM_CODES.emailTaken);
    }
    // The links sent to the old address prove nothing any more.
    await deleteEmailTokensOf(this.db.tx, user.id);
    await this.events.record({ type: 'email_changed', userId: user.id, client });
    await this.mail.notify('email_changed', user, client);
  }
}

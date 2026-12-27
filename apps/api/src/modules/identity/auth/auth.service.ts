import {
  IDENTITY_PROBLEM_CODES,
  PROBLEM_CODES,
  type Account,
  type ChangePassword,
  type ConfirmPassword,
  type SignIn,
  type SignUp,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import type { ClientInfo } from '../../../platform/auth/client.js';
import type { CurrentUser } from '../../../platform/auth/current-user.js';
import { Db } from '../../../platform/db/db.js';
import { ProblemException } from '../../../platform/http/problem.js';
import { AccountService } from '../users/account.service.js';
import { AccountMailService } from './account-mail.service.js';
import { hasSignedInFrom, isNewAddress } from '../events/auth-events.queries.js';
import { AuthEventsService } from '../events/auth-events.service.js';
import { refuseEmailInPassword } from './password-policy.js';
import { Passwords } from './passwords.js';
import { SessionsService, type NewSession } from '../sessions/sessions.service.js';
import { SignInThrottle, type Attempt } from './sign-in-throttle.js';
import { TwoFactorService } from '../two-factor/two-factor.service.js';
import {
  findCredentials,
  findUser,
  holdPasswordHash,
  insertUser,
  renewPasswordHash,
  replacePassword,
  type UserRow,
} from '../users/users.queries.js';

export type SignInOutcome =
  | { readonly next: 'done'; readonly account: Account; readonly session: NewSession }
  | { readonly next: 'enter_code'; readonly challenge: NewSession }
  | { readonly next: 'confirm_email' };

type SignedIn = Extract<SignInOutcome, { next: 'done' }>;

const invalidCredentials = (status: 401 | 403): ProblemException =>
  new ProblemException(status, IDENTITY_PROBLEM_CODES.invalidCredentials);

@Injectable()
export class AuthService {
  constructor(
    private readonly db: Db,
    private readonly accounts: AccountService,
    private readonly passwords: Passwords,
    private readonly sessions: SessionsService,
    private readonly throttle: SignInThrottle,
    private readonly events: AuthEventsService,
    private readonly mail: AccountMailService,
    private readonly twoFactor: TwoFactorService,
  ) {}

  /** With mail the answer is the same whether or not the address has an account. */
  async signUp(
    body: SignUp,
    locale: string,
    client: ClientInfo,
    presentedToken: string | undefined,
  ): Promise<SignInOutcome> {
    refuseEmailInPassword(body.password, body.email, 'password');
    const passwordHash = await this.passwords.hash(body.password);
    return this.db.transaction(async () => {
      const id = await insertUser(this.db.tx, {
        email: body.email,
        name: body.name,
        locale,
        passwordHash,
        roles: ['customer'],
      });
      if (this.mail.isEnabled) {
        if (id === undefined) await this.mail.tellAccountExists(body.email);
        else {
          await this.events.record({ type: 'signed_up', userId: id, client });
          await this.mail.askToVerify(id);
        }
        return { next: 'confirm_email' };
      }
      if (id === undefined) {
        // Says that the address has an account. Without mail there is no other
        // way to tell the person who typed it; the route is limited for it.
        throw new ProblemException(409, IDENTITY_PROBLEM_CODES.emailTaken);
      }
      if (presentedToken !== undefined) await this.sessions.endPresented(presentedToken);
      await this.events.record({ type: 'signed_up', userId: id, client });
      const session = await this.sessions.start({ id, roles: ['customer'] }, client);
      return { next: 'done', account: await this.accounts.read(id), session };
    });
  }

  /**
   * A wrong password and an unknown address get the same answer after the same work. The
   * session the device already had ends: a token from before signing in never becomes one from
   * after it.
   */
  async signIn(
    body: SignIn,
    client: ClientInfo,
    presentedToken: string | undefined,
  ): Promise<SignInOutcome> {
    const attempt = await this.startAttempt(body.email, client);
    const found = await findCredentials(this.db.tx, body);
    const isRight = await this.passwords.verify(body.password, found?.passwordHash);
    if (!found || !isRight) {
      await this.events.record({ type: 'sign_in_failed', userId: found?.userId ?? null, client });
      throw invalidCredentials(401);
    }
    attempt.succeeded();
    if (found.status !== 'active') {
      await this.events.record({ type: 'sign_in_failed', userId: found.userId, client });
      throw new ProblemException(403, IDENTITY_PROBLEM_CODES.accountDisabled);
    }

    const renewedHash = this.passwords.isOutdated(found.passwordHash)
      ? await this.passwords.hash(body.password)
      : undefined;
    return this.db.transaction(async () => {
      // Checking took a moment. A password changed or reset meanwhile must
      // neither be written over nor be followed by a session of the old one.
      if (!(await holdPasswordHash(this.db.tx, found.userId, found.passwordHash))) {
        throw invalidCredentials(401);
      }
      if (renewedHash !== undefined) {
        await renewPasswordHash(this.db.tx, found.userId, renewedHash);
      }
      const user = await findUser(this.db.tx, found.userId);
      if (!user) throw invalidCredentials(401);
      if (await this.twoFactor.isAskedOf(user)) {
        return { next: 'enter_code', challenge: await this.twoFactor.challenge(user.id) };
      }
      return this.complete(user, false, client, presentedToken);
    });
  }

  async verifyCode(
    given: { readonly token: string | undefined; readonly code: string },
    client: ClientInfo,
    presentedToken: string | undefined,
  ): Promise<SignedIn> {
    return this.twoFactor.verify(given, client, (user) =>
      this.complete(user, true, client, presentedToken),
    );
  }

  private async complete(
    user: UserRow,
    twoFactorEnabled: boolean,
    client: ClientInfo,
    presentedToken: string | undefined,
  ): Promise<SignedIn> {
    if (presentedToken !== undefined) await this.sessions.endPresented(presentedToken);
    if (await isNewAddress(this.db.tx, user.id, client.address)) {
      await this.mail.notify('new_device', user, client);
    }
    await this.events.record({ type: 'signed_in', userId: user.id, client });
    const session = await this.sessions.start(user, client);
    return { next: 'done', account: this.accounts.describe(user, twoFactorEnabled), session };
  }

  async signOut(user: CurrentUser, client: ClientInfo): Promise<void> {
    await this.db.transaction(async () => {
      await this.sessions.end(user.sessionId);
      await this.events.record({ type: 'signed_out', userId: user.id, client });
    });
  }

  async signOutEverywhere(user: CurrentUser, client: ClientInfo): Promise<void> {
    await this.db.transaction(async () => {
      await this.sessions.endAllOf(user.id);
      await this.events.record({ type: 'signed_out_everywhere', userId: user.id, client });
    });
  }

  async confirmPassword(
    user: CurrentUser,
    body: ConfirmPassword,
    client: ClientInfo,
  ): Promise<void> {
    const found = await findCredentials(this.db.tx, user);
    // 403, not 401: the person is signed in, and stays so.
    if (!found) throw invalidCredentials(403);
    const attempt = await this.startAttempt(found.email, client);
    if (!(await this.passwords.verify(body.password, found.passwordHash))) {
      throw invalidCredentials(403);
    }
    attempt.succeeded();
    await this.sessions.confirmPassword(user.sessionId);
  }

  async changePassword(user: CurrentUser, body: ChangePassword, client: ClientInfo): Promise<void> {
    const found = await findCredentials(this.db.tx, user);
    if (!found) throw new ProblemException(404, PROBLEM_CODES.notFound);
    const { email } = found;
    refuseEmailInPassword(body.newPassword, email, 'newPassword');
    const passwordHash = await this.passwords.hash(body.newPassword);
    await this.db.transaction(async () => {
      await replacePassword(this.db.tx, user.id, passwordHash);
      await this.sessions.endAllOf(user.id, user.sessionId);
      await this.events.record({ type: 'password_changed', userId: user.id, client });
      await this.mail.notify('password_changed', { id: user.id, email }, client);
    });
  }

  private async startAttempt(email: string, { address }: ClientInfo): Promise<Attempt> {
    const started = await this.throttle.start(
      email,
      address,
      async () => address !== null && (await hasSignedInFrom(this.db.tx, email, address)),
    );
    if ('succeeded' in started) return started;
    throw new ProblemException(429, PROBLEM_CODES.tooManyRequests, {
      retryAfter: started.waitSeconds,
    });
  }
}

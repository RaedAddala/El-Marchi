import {
  IDENTITY_PROBLEM_CODES,
  isStaff,
  PROBLEM_CODES,
  type ChangeTwoFactor,
  type SecuritySettings,
  type UpdateSecuritySettings,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import type { ClientInfo } from '../../../platform/auth/client.js';
import type { CurrentUser } from '../../../platform/auth/current-user.js';
import { Db } from '../../../platform/db/db.js';
import { ProblemException } from '../../../platform/http/problem.js';
import { TwoFactorSetting } from './two-factor.setting.js';
import { AccountMailService, CODE_MINUTES } from '../auth/account-mail.service.js';
import { AuthEventsService } from '../events/auth-events.service.js';
import {
  countAttempt,
  countChallenges,
  countResend,
  deleteChallenge,
  findChallenge,
  insertChallenge,
  takeChallenge,
} from './challenges.queries.js';
import { mailDisabled } from '../auth/email.service.js';
import { hashToken, newToken } from '../../../platform/auth/tokens.js';
import type { NewSession } from '../sessions/sessions.service.js';
import { SignInThrottle } from '../auth/sign-in-throttle.js';
import { findUser, markEmailVerified, updateUser, type UserRow } from '../users/users.queries.js';

const MAX_ATTEMPTS = 5;
const MAX_CODES = 4;
const RESEND_AFTER_MS = 60_000;
const MAX_CHALLENGES = 5;

const challengeExpired = (): ProblemException =>
  new ProblemException(401, IDENTITY_PROBLEM_CODES.challengeExpired);

const tooManyRequests = (retryAfter: number): ProblemException =>
  new ProblemException(429, PROBLEM_CODES.tooManyRequests, { retryAfter });

@Injectable()
export class TwoFactorService {
  constructor(
    private readonly db: Db,
    private readonly setting: TwoFactorSetting,
    private readonly mail: AccountMailService,
    private readonly events: AuthEventsService,
    private readonly throttle: SignInThrottle,
  ) {}

  async isAskedOf(user: Pick<UserRow, 'roles' | 'twoFactorEnabled'>): Promise<boolean> {
    const mode = await this.setting.mode();
    return (
      mode !== 'off' && (user.twoFactorEnabled || (mode === 'required' && isStaff(user.roles)))
    );
  }

  async challenge(userId: string): Promise<NewSession> {
    if ((await countChallenges(this.db.tx, userId)) >= MAX_CHALLENGES) {
      throw tooManyRequests(CODE_MINUTES * 60);
    }
    const token = newToken();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + CODE_MINUTES * 60_000);
    const id = await insertChallenge(this.db.tx, {
      userId,
      tokenHash: hashToken(token),
      lastSentAt: now,
      expiresAt,
    });
    await this.mail.sendCode(id);
    return { token, expiresAt };
  }

  /**
   * Wrong codes are counted for this sign-in and for the person, so that someone with the
   * password cannot go on guessing in new sign-ins.
   */
  async verify<Result>(
    { token, code }: { readonly token: string | undefined; readonly code: string },
    client: ClientInfo,
    complete: (user: UserRow) => Promise<Result>,
  ): Promise<Result> {
    const tokenHash = hashToken(token ?? '');
    const waiting = await findChallenge(this.db.tx, tokenHash);
    if (!waiting) throw challengeExpired();
    const attempt = await this.throttle.start(`code:${waiting.userId}`, client.address, () =>
      Promise.resolve(false),
    );
    if (!('succeeded' in attempt)) throw tooManyRequests(attempt.waitSeconds);

    const challenge = await countAttempt(this.db.tx, tokenHash, MAX_ATTEMPTS);
    if (!challenge) throw challengeExpired();
    const isRight =
      challenge.codeHash !== null &&
      timingSafeEqual(
        Buffer.from(challenge.codeHash),
        Buffer.from(this.mail.hashCode(challenge.id, code)),
      );
    if (!isRight) {
      await this.events.record({ type: 'two_factor_failed', userId: challenge.userId, client });
      if (challenge.attempts < MAX_ATTEMPTS) {
        throw new ProblemException(401, IDENTITY_PROBLEM_CODES.invalidCode);
      }
      await deleteChallenge(this.db.tx, challenge.id);
      throw challengeExpired();
    }

    const result = await this.db.transaction(async () => {
      // Taken first: whoever ends this person's sign-ins meanwhile has then either done so or waits.
      if (!(await takeChallenge(this.db.tx, challenge.id))) throw challengeExpired();
      // The code came by mail, so whoever entered it reads that address.
      await markEmailVerified(this.db.tx, challenge.userId);
      const user = await findUser(this.db.tx, challenge.userId);
      if (user?.status !== 'active') throw challengeExpired();
      return complete(user);
    });
    attempt.succeeded();
    return result;
  }

  async resend(token: string | undefined): Promise<void> {
    const challenge = await findChallenge(this.db.tx, hashToken(token ?? ''));
    if (!challenge) throw challengeExpired();
    await this.db.transaction(async () => {
      const now = Date.now();
      const isCounted = await countResend(this.db.tx, challenge.id, {
        notSince: new Date(now - RESEND_AFTER_MS),
        most: MAX_CODES,
      });
      if (!isCounted) {
        const next =
          challenge.codesSent >= MAX_CODES
            ? challenge.expiresAt.getTime()
            : challenge.lastSentAt.getTime() + RESEND_AFTER_MS;
        throw tooManyRequests(Math.max(1, Math.ceil((next - now) / 1000)));
      }
      await this.mail.sendCode(challenge.id);
    });
  }

  async change(
    { id }: CurrentUser,
    { enabled }: ChangeTwoFactor,
    client: ClientInfo,
  ): Promise<void> {
    const mode = await this.setting.mode();
    if (mode === 'off') {
      throw new ProblemException(409, IDENTITY_PROBLEM_CODES.twoFactorUnavailable);
    }
    await this.db.transaction(async () => {
      const user = await findUser(this.db.tx, id);
      if (!user) throw new ProblemException(404, PROBLEM_CODES.notFound);
      if (!enabled && mode === 'required' && isStaff(user.roles)) {
        throw new ProblemException(409, IDENTITY_PROBLEM_CODES.twoFactorRequired);
      }
      // A code sent to an address with a typing error would lock its owner out.
      if (enabled) this.requireVerified(user);
      if (user.twoFactorEnabled === enabled) return;
      await updateUser(this.db.tx, id, { twoFactorEnabled: enabled });
      const type = enabled ? 'two_factor_enabled' : 'two_factor_disabled';
      await this.events.record({ type, userId: id, client });
      await this.mail.notify(type, user, client);
    });
  }

  async settings(): Promise<SecuritySettings> {
    return { twoFactor: await this.setting.mode(), twoFactorAvailable: this.setting.isAvailable };
  }

  async changeSettings(
    { twoFactor }: UpdateSecuritySettings,
    actor: CurrentUser,
    client: ClientInfo,
  ): Promise<SecuritySettings> {
    if (!this.setting.isAvailable) throw mailDisabled();
    return this.db.transaction(async () => {
      if (twoFactor === 'required') {
        const user = await findUser(this.db.tx, actor.id);
        if (user) this.requireVerified(user);
      }
      await this.setting.change(twoFactor, actor.id);
      await this.events.record({
        type: 'security_settings_changed',
        userId: actor.id,
        actorId: actor.id,
        client,
      });
      return this.settings();
    });
  }

  private requireVerified(user: UserRow): void {
    if (user.emailVerifiedAt) return;
    throw new ProblemException(409, IDENTITY_PROBLEM_CODES.emailNotVerified);
  }
}

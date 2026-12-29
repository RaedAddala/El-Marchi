import { Injectable, type OnModuleInit } from '@nestjs/common';
import { createHmac, randomInt } from 'node:crypto';
import * as z from 'zod';
import { TWO_FACTOR_CODE_LENGTH } from '@el-marchi/contracts';
import type { ClientInfo } from '../../../platform/auth/client.js';
import { InjectConfig, type Config } from '../../../platform/config/config.js';
import { Db } from '../../../platform/db/db.js';
import { Jobs } from '../../../platform/jobs/jobs.service.js';
import { NOTICES } from '../../../platform/mail/mail-texts.js';
import { Mailer } from '../../../platform/mail/mailer.service.js';
import { setCode } from '../two-factor/challenges.queries.js';
import {
  countEmailTokens,
  insertEmailToken,
  deleteEmailToken,
  type EmailTokenPurpose,
} from './email-tokens.queries.js';
import { hashToken, newToken } from '../../../platform/auth/tokens.js';
import {
  findUser,
  findUserByEmail,
  passwordChangedSince,
  type UserRow,
} from '../users/users.queries.js';

const LINK_MINUTES = 30;
export const CODE_MINUTES = 10;

const MINUTE_MS = 60_000;
const MAX_LINKS = 3;

type Notice = (typeof NOTICES)[number];

const accountMail = {
  name: 'identity_mail',
  schema: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('verify_email'), userId: z.uuid() }),
    z.object({ kind: z.literal('account_exists'), email: z.string() }),
    z.object({ kind: z.literal('password_reset'), email: z.string() }),
    z.object({
      kind: z.literal('account_deleted'),
      reader: z.object({ to: z.string(), name: z.string(), locale: z.string() }),
    }),
    z.object({
      kind: z.literal('confirm_new_email'),
      userId: z.uuid(),
      newEmail: z.string(),
      askedAt: z.iso.datetime(),
    }),
    z.object({ kind: z.literal('two_factor_code'), challengeId: z.uuid() }),
    z.object({
      kind: z.literal('notice'),
      notice: z.enum(NOTICES),
      userId: z.uuid(),
      to: z.string(),
      at: z.iso.datetime(),
      address: z.string().nullable(),
      userAgent: z.string().nullable(),
    }),
  ]),
};

type AccountMail = z.output<typeof accountMail.schema>;

const READER = ['id', 'status', 'name', 'locale'] as const;

/** Secrets are made when the mail is written: a job is a database row and must hold none. */
@Injectable()
export class AccountMailService implements OnModuleInit {
  constructor(
    private readonly db: Db,
    private readonly jobs: Jobs,
    private readonly mailer: Mailer,
    @InjectConfig() private readonly config: Config,
  ) {}

  onModuleInit(): void {
    this.jobs.handle(accountMail, async (mail) => {
      if (this.mailer.isEnabled) await this.write(mail);
    });
  }

  get isEnabled(): boolean {
    return this.mailer.isEnabled;
  }

  async askToVerify(userId: string): Promise<void> {
    await this.queue({ kind: 'verify_email', userId });
  }

  async tellAccountExists(email: string): Promise<void> {
    await this.queue({ kind: 'account_exists', email }, { key: `exists:${email}`, seconds: 3600 });
  }

  /** The job looks the account up, so the response time does not reveal it. */
  async sendPasswordReset(email: string): Promise<void> {
    await this.queue({ kind: 'password_reset', email });
  }

  async askToConfirmNewEmail(userId: string, newEmail: string): Promise<void> {
    await this.queue({
      kind: 'confirm_new_email',
      userId,
      newEmail,
      askedAt: new Date().toISOString(),
    });
  }

  async sendCode(challengeId: string): Promise<void> {
    await this.queue({ kind: 'two_factor_code', challengeId });
  }

  async sayGoodbye({
    email,
    name,
    locale,
  }: Pick<UserRow, 'email' | 'name' | 'locale'>): Promise<void> {
    await this.queue({ kind: 'account_deleted', reader: { to: email, name, locale } });
  }

  async notify(
    notice: Notice,
    user: { readonly id: string; readonly email: string },
    client: ClientInfo,
  ): Promise<void> {
    await this.queue({
      kind: 'notice',
      notice,
      userId: user.id,
      to: user.email,
      at: new Date().toISOString(),
      address: client.address,
      userAgent: client.userAgent,
    });
  }

  private async queue(
    mail: AccountMail,
    once?: { readonly key: string; readonly seconds: number },
  ): Promise<void> {
    if (this.mailer.isEnabled) await this.jobs.send(accountMail, mail, once);
  }

  private async write(mail: AccountMail): Promise<void> {
    switch (mail.kind) {
      case 'verify_email': {
        const user = await findUser(this.db.tx, mail.userId, ...READER, 'email', 'emailVerifiedAt');
        if (!user || user.emailVerifiedAt) return;
        await this.sendLink('verify_email', 'verify_email', user, user.email);
        return;
      }
      case 'confirm_new_email': {
        const user = await findUser(this.db.tx, mail.userId, ...READER);
        if (!user || (await passwordChangedSince(this.db.tx, user.id, new Date(mail.askedAt)))) {
          return;
        }
        if (await findUserByEmail(this.db.tx, mail.newEmail, 'id')) {
          await this.tellAccountExists(mail.newEmail);
          return;
        }
        await this.sendLink('confirm_new_email', 'change_email', user, mail.newEmail);
        return;
      }
      case 'password_reset': {
        const user = await findUserByEmail(this.db.tx, mail.email, ...READER);
        if (user) await this.sendLink('password_reset', 'reset_password', user, mail.email);
        return;
      }
      case 'account_exists': {
        const user = await findUserByEmail(this.db.tx, mail.email, 'name', 'locale');
        if (!user) return;
        await this.mailer.send({
          ...user,
          to: mail.email,
          template: 'account_exists',
          path: '/sign-in',
        });
        return;
      }
      case 'account_deleted':
        await this.mailer.send({ ...mail.reader, template: 'account_deleted' });
        return;
      case 'two_factor_code':
        await this.sendCodeOf(mail.challengeId);
        return;
      case 'notice': {
        const user = await findUser(this.db.tx, mail.userId, 'name', 'locale');
        if (!user) return;
        await this.mailer.send({
          ...user,
          to: mail.to,
          template: mail.notice,
          occasion: { at: new Date(mail.at), address: mail.address, userAgent: mail.userAgent },
        });
      }
    }
  }

  private async sendLink(
    template: 'verify_email' | 'confirm_new_email' | 'password_reset',
    purpose: EmailTokenPurpose,
    { id: userId, status, name, locale }: Pick<UserRow, (typeof READER)[number]>,
    to: string,
  ): Promise<void> {
    if (status !== 'active') return;
    if ((await countEmailTokens(this.db.tx, userId, purpose)) >= MAX_LINKS) return;

    const token = newToken();
    const tokenHash = hashToken(token);
    await insertEmailToken(this.db.tx, {
      userId,
      purpose,
      email: to,
      tokenHash,
      expiresAt: new Date(Date.now() + LINK_MINUTES * MINUTE_MS),
    });
    const page = purpose === 'reset_password' ? '/reset-password' : '/confirm-email';
    try {
      await this.mailer.send({
        name,
        locale,
        to,
        template,
        values: { minutes: LINK_MINUTES },
        // After the `#`: never sent to a server, so in no log.
        path: `${page}#token=${token}`,
      });
    } catch (error) {
      await deleteEmailToken(this.db.tx, tokenHash);
      throw error;
    }
  }

  private async sendCodeOf(challengeId: string): Promise<void> {
    const code = String(randomInt(10 ** TWO_FACTOR_CODE_LENGTH)).padStart(
      TWO_FACTOR_CODE_LENGTH,
      '0',
    );
    const userId = await setCode(this.db.tx, challengeId, this.hashCode(challengeId, code));
    const user = userId && (await findUser(this.db.tx, userId, 'email', 'name', 'locale'));
    if (!user) return;
    const { email: to, name, locale } = user;
    await this.mailer.send({
      ...{ to, name, locale },
      template: 'two_factor_code',
      values: { minutes: CODE_MINUTES },
      code,
    });
  }

  /** Keyed, or six digits could be brute-forced from a stolen table. */
  hashCode(challengeId: string, code: string): string {
    return createHmac('sha256', this.config.appSecret)
      .update(`two-factor:${challengeId}:${code}`)
      .digest('hex');
  }
}

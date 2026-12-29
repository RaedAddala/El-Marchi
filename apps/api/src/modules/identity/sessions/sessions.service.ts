import {
  isStaff,
  type AccountExport,
  type Page,
  type PageQuery,
  type Role,
  type Session,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import type { ClientInfo } from '../../../platform/auth/client.js';
import type { CurrentUser } from '../../../platform/auth/current-user.js';
import { InjectConfig, type Config } from '../../../platform/config/config.js';
import { Db } from '../../../platform/db/db.js';
import { toPage } from '../../../platform/db/listing.js';
import { notFound } from '../../../platform/http/problem.js';
import { AccountMailService } from '../auth/account-mail.service.js';
import { AuthEventsService } from '../events/auth-events.service.js';
import { deleteChallengesOf } from '../two-factor/challenges.queries.js';
import { hashToken, newToken, renewToken } from '../../../platform/auth/tokens.js';
import {
  deleteSession,
  deleteSessionByToken,
  deleteSessionOf,
  deleteSessionsOf,
  findPresentedSession,
  insertSession,
  selectSessionsOf,
  shortenSessions,
  updateReauthAt,
  updateSessionInUse,
  type PresentedSession,
} from './sessions.queries.js';
import type { sessions } from '../identity.schema.js';
import { findUser } from '../users/users.queries.js';

const DEVICE = ['id', 'ip', 'userAgent', 'lastSeenAt'] as const;
const EVERYTHING = { page: 1, pageSize: 10_000 };

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;
const LIFETIMES = {
  customers: { idle: 30 * DAY_MS, absolute: 90 * DAY_MS },
  staff: { idle: 12 * HOUR_MS, absolute: 7 * DAY_MS },
} as const;

const RENEW_AFTER_MS = HOUR_MS;
/** For requests still under way with the previous token. */
const GRACE_MS = 30_000;
const TOUCH_EVERY_MS = 60_000;

export interface AuthenticatedSession {
  readonly sessionId: string;
  readonly userId: string;
  readonly roles: readonly Role[];
  readonly emailVerified: boolean;
  readonly passwordConfirmedAt: Date;
  readonly expiresAt: Date;
  readonly renewedToken?: string;
}

export interface NewSession {
  readonly token: string;
  readonly expiresAt: Date;
}

const later = (from: Date, milliseconds: number): Date => new Date(from.getTime() + milliseconds);
const sooner = (a: Date, b: Date): Date => (a < b ? a : b);

@Injectable()
export class SessionsService {
  constructor(
    private readonly db: Db,
    private readonly events: AuthEventsService,
    private readonly mail: AccountMailService,
    @InjectConfig() private readonly config: Config,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(SessionsService.name);
  }

  async start(
    user: { id: string; roles: readonly Role[] },
    client: ClientInfo,
  ): Promise<NewSession> {
    const token = newToken();
    const now = new Date();
    const lifetime = this.lifetimeOf(user.roles);
    const expiresAt = later(now, lifetime.absolute);
    await insertSession(this.db.tx, {
      userId: user.id,
      tokenHash: hashToken(token),
      rotatedAt: now,
      receivedAt: now,
      reauthAt: now,
      lastSeenAt: now,
      idleExpiresAt: later(now, lifetime.idle),
      absoluteExpiresAt: expiresAt,
      ip: client.address,
      userAgent: client.userAgent,
      createdAt: now,
    });
    return { token, expiresAt };
  }

  async authenticate(token: string, client: ClientInfo): Promise<AuthenticatedSession | undefined> {
    const presented = await this.usable(token);
    if (!presented) return undefined;
    if (!presented.isCurrentToken) return this.withPreviousToken(token, presented, client);

    const used = await this.withCurrentToken(token, presented);
    if (used) return used;
    // Another request renewed the token meanwhile, or the session is gone.
    const again = await this.usable(token);
    return again && this.withPreviousToken(token, again, client);
  }

  private async usable(token: string): Promise<PresentedSession | undefined> {
    const presented = await findPresentedSession(this.db.tx, hashToken(token));
    if (!presented) return undefined;
    const { session, status } = presented;
    const now = new Date();
    if (status === 'active' && now < session.idleExpiresAt && now < session.absoluteExpiresAt) {
      return presented;
    }
    await deleteSession(this.db.tx, session.id);
    return undefined;
  }

  private async withCurrentToken(
    token: string,
    presented: PresentedSession,
  ): Promise<AuthenticatedSession | undefined> {
    const { session, roles } = presented;
    const tokenHash = hashToken(token);
    const now = new Date();
    const age = (moment: Date): number => now.getTime() - moment.getTime();
    const isDue = age(session.rotatedAt) >= RENEW_AFTER_MS;
    const isTouched = isDue || age(session.lastSeenAt) >= TOUCH_EVERY_MS;

    const renewalSalt = isDue ? newToken() : undefined;
    const renewedToken = renewalSalt && renewToken(token, renewalSalt);
    const change = {
      ...(session.receivedAt === null && { receivedAt: now }),
      ...(isTouched && {
        lastSeenAt: now,
        idleExpiresAt: sooner(later(now, this.lifetimeOf(roles).idle), session.absoluteExpiresAt),
      }),
      ...(renewedToken !== undefined && {
        tokenHash: hashToken(renewedToken),
        previousTokenHash: tokenHash,
        renewalSalt,
        rotatedAt: now,
        receivedAt: null,
      }),
    };
    if (
      Object.keys(change).length > 0 &&
      !(await updateSessionInUse(this.db.tx, tokenHash, change))
    ) {
      return undefined;
    }
    return this.toAuthenticated(presented, renewedToken);
  }

  /**
   * Valid until the client has shown the new token, plus a grace period. After that, one of the
   * two holders is a thief, so the session ends for both.
   */
  private async withPreviousToken(
    token: string,
    presented: PresentedSession,
    client: ClientInfo,
  ): Promise<AuthenticatedSession | undefined> {
    const { session, renewalSalt } = presented;
    if (session.receivedAt === null && renewalSalt !== null) {
      return this.toAuthenticated(presented, renewToken(token, renewalSalt));
    }
    if (session.receivedAt !== null && Date.now() - session.receivedAt.getTime() <= GRACE_MS) {
      return this.toAuthenticated(presented);
    }
    this.logger.warn(
      { userId: session.userId, sessionId: session.id },
      'A session token was used after it had been replaced; the session is ended',
    );
    await this.db.transaction(async () => {
      if (!(await deleteSession(this.db.tx, session.id))) return;
      await this.events.record({ type: 'session_replayed', userId: session.userId, client });
      const user = await findUser(this.db.tx, session.userId, 'id', 'email');
      if (user) await this.mail.notify('session_replayed', user, client);
    });
    return undefined;
  }

  async list(user: CurrentUser, query: PageQuery): Promise<Page<Session>> {
    const { rows, total } = await selectSessionsOf(this.db.tx, user.id, query, ...DEVICE);
    return toPage(
      rows.map((row) => toSession(row, user.sessionId)),
      { total },
      query,
    );
  }

  async export(user: CurrentUser): Promise<AccountExport['sessions']> {
    const { rows } = await selectSessionsOf(
      this.db.tx,
      user.id,
      EVERYTHING,
      ...DEVICE,
      'createdAt',
    );
    return rows.map((row) => ({
      ...toSession(row, user.sessionId),
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async revoke(user: CurrentUser, id: string, client: ClientInfo): Promise<void> {
    await this.db.transaction(async () => {
      if (!(await deleteSessionOf(this.db.tx, user.id, id))) {
        throw notFound();
      }
      await this.events.record({ type: 'session_revoked', userId: user.id, client });
    });
  }

  async end(id: string): Promise<void> {
    await deleteSession(this.db.tx, id);
  }

  async endPresented(token: string): Promise<void> {
    await deleteSessionByToken(this.db.tx, hashToken(token));
  }

  /** Challenges first: a sign-in that is just completing is waited for, and its session deleted. */
  async endAllOf(userId: string, keepId?: string): Promise<void> {
    await deleteChallengesOf(this.db.tx, userId);
    await deleteSessionsOf(this.db.tx, userId, keepId);
  }

  async confirmPassword(id: string): Promise<void> {
    await updateReauthAt(this.db.tx, id, new Date());
  }

  async applyRoles(userId: string, roles: readonly Role[]): Promise<void> {
    const now = new Date();
    const lifetime = this.lifetimeOf(roles);
    await shortenSessions(this.db.tx, userId, {
      idleExpiresAt: later(now, lifetime.idle),
      absoluteExpiresAt: later(now, lifetime.absolute),
    });
  }

  private lifetimeOf(roles: readonly Role[]): { idle: number; absolute: number } {
    return isStaff(roles) ? LIFETIMES.staff : LIFETIMES.customers;
  }

  private toAuthenticated(
    { session, roles, emailVerifiedAt }: PresentedSession,
    renewedToken?: string,
  ): AuthenticatedSession {
    return {
      sessionId: session.id,
      userId: session.userId,
      roles,
      emailVerified: this.config.mail === undefined || emailVerifiedAt !== null,
      passwordConfirmedAt: session.reauthAt,
      expiresAt: session.absoluteExpiresAt,
      ...(renewedToken !== undefined && { renewedToken }),
    };
  }
}

function toSession(
  row: Pick<typeof sessions.$inferSelect, (typeof DEVICE)[number]>,
  currentId: string,
): Session {
  return {
    id: row.id,
    current: row.id === currentId,
    address: row.ip,
    userAgent: row.userAgent,
    lastSeenAt: row.lastSeenAt.toISOString(),
  };
}

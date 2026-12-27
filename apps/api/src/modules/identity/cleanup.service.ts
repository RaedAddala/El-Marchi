import { Injectable, type OnModuleInit } from '@nestjs/common';
import { and, isNull, lt, or } from 'drizzle-orm';
import * as z from 'zod';
import { Db } from '../../platform/db/db.js';
import { defineJob } from '../../platform/jobs/job.js';
import { Jobs } from '../../platform/jobs/jobs.service.js';
import { authEvents, emailTokens, sessions, twoFactorChallenges } from './identity.schema.js';

const cleanup = defineJob('identity_cleanup', z.object({}));

const DAY_MS = 24 * 60 * 60_000;
/** A year of what happened to an account: long enough to look into a theft that is noticed late. */
const KEEP_EVENTS_DAYS = 365;
/** Sign-ins that failed for an address nobody has are of use only while someone is guessing. */
const KEEP_ANONYMOUS_EVENTS_DAYS = 30;

@Injectable()
export class CleanupService implements OnModuleInit {
  constructor(
    private readonly db: Db,
    private readonly jobs: Jobs,
  ) {}

  onModuleInit(): void {
    this.jobs.handle(cleanup, () => this.run(), { cron: '17 3 * * *' });
  }

  private async run(): Promise<void> {
    const now = new Date();
    const before = (days: number): Date => new Date(now.getTime() - days * DAY_MS);
    const { tx } = this.db;
    await tx
      .delete(sessions)
      .where(or(lt(sessions.idleExpiresAt, now), lt(sessions.absoluteExpiresAt, now)));
    await tx.delete(emailTokens).where(lt(emailTokens.expiresAt, now));
    await tx.delete(twoFactorChallenges).where(lt(twoFactorChallenges.expiresAt, now));
    await tx
      .delete(authEvents)
      .where(
        or(
          lt(authEvents.createdAt, before(KEEP_EVENTS_DAYS)),
          and(
            isNull(authEvents.userId),
            lt(authEvents.createdAt, before(KEEP_ANONYMOUS_EVENTS_DAYS)),
          ),
        ),
      );
  }
}

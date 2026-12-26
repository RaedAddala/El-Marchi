import { Injectable } from '@nestjs/common';
import { HealthIndicatorService, type HealthIndicatorResult } from '@nestjs/terminus';
import { sql } from 'drizzle-orm';
import { PinoLogger } from 'nestjs-pino';
import { Db } from '../db/db.js';
import { describeError } from '../http/problem.js';

/**
 * How long the database gets to answer. A server that is frozen or cut off
 * does not refuse a query, it leaves it waiting; without a limit the health
 * route would wait with it and tell whoever is probing nothing.
 */
const ANSWER_WITHIN_MS = 3000;

/** Rejects when `work` has not settled in time. The work itself is left to end on its own. */
async function within<T>(milliseconds: number, work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`No answer within ${milliseconds} ms`));
    }, milliseconds);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Up when the database answers a trivial query in time. */
@Injectable()
export class DatabaseHealthIndicator {
  constructor(
    private readonly db: Db,
    private readonly indicators: HealthIndicatorService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(DatabaseHealthIndicator.name);
  }

  async check(): Promise<HealthIndicatorResult> {
    const indicator = this.indicators.check('database');
    try {
      await within(ANSWER_WITHIN_MS, this.db.tx.execute(sql`select 1`));
      return indicator.up();
    } catch (error) {
      // The answer only says that the API is unavailable; the reason goes to the log.
      this.logger.error({ err: describeError(error) }, 'The database does not answer');
      return indicator.down();
    }
  }
}

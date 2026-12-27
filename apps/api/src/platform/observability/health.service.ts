import { PROBLEM_CODES } from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { PinoLogger } from 'nestjs-pino';
import { setTimeout } from 'node:timers/promises';
import { Db } from '../db/db.js';
import { describeError, ProblemException } from '../http/problem.js';
import { StorageService } from '../storage/storage.service.js';

const ANSWER_WITHIN_MS = 3000;
/** Anybody may ask, as often as they like. */
const KEEP_ANSWER_MS = 2000;

/** A service that is frozen does not refuse a request, it leaves it waiting. */
async function isLate(): Promise<never> {
  await setTimeout(ANSWER_WITHIN_MS, undefined, { ref: false });
  throw new Error(`No answer within ${ANSWER_WITHIN_MS} ms`);
}

@Injectable()
export class HealthService {
  private latest: { readonly at: number; readonly isReady: Promise<boolean> } | undefined;

  constructor(
    private readonly db: Db,
    private readonly storage: StorageService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(HealthService.name);
  }

  /** Throws a 503 when something is down. Which part it is goes to the log, not in the answer. */
  async check(): Promise<void> {
    if (!this.latest || Date.now() - this.latest.at > KEEP_ANSWER_MS) {
      this.latest = { at: Date.now(), isReady: this.isReady() };
    }
    if (await this.latest.isReady) return;
    throw new ProblemException(503, PROBLEM_CODES.serviceUnavailable);
  }

  private async isReady(): Promise<boolean> {
    const areUp = await Promise.all([
      this.isUp('The database does not answer', this.db.tx.execute(sql`select 1`)),
      this.isUp('The file storage cannot be used', this.storage.check()),
    ]);
    return !areUp.includes(false);
  }

  private async isUp(failure: string, work: Promise<unknown>): Promise<boolean> {
    try {
      await Promise.race([work, isLate()]);
      return true;
    } catch (error) {
      this.logger.error({ err: describeError(error) }, failure);
      return false;
    }
  }
}

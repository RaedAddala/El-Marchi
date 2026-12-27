import type { FailedJob } from '@el-marchi/contracts';
import { Injectable, type BeforeApplicationShutdown } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { PinoLogger } from 'nestjs-pino';
import { fromDrizzle, PgBoss } from 'pg-boss';
import * as z from 'zod';
import { InjectConfig, type Config } from '../config/config.js';
import { Db } from '../db/db.js';
import { describeError } from '../http/problem.js';
import type { JobDefinition } from './job.js';

export const DEAD_LETTERS = 'dead_letters';

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;

const START_AGAIN_MS = 5000;

/** Tried again after about 1, 2, 4, 8, 16, 32 and 60 minutes, then given up. */
const RETRIES = {
  retryLimit: 7,
  retryDelay: 30,
  retryBackoff: true,
  retryDelayMax: 60 * MINUTE,
} as const;

const KEEP_FAILED = { retentionSeconds: 30 * DAY } as const;
/** The queue is asked for no more at a time. */
const MOST_FAILED = 1000;

/** The polling is for what no notice announces: a job whose next try is due. */
const WORKERS = { batchSize: 1, localConcurrency: 2, notifyPollingIntervalSeconds: 10 } as const;

interface Worker {
  readonly run: (data: unknown) => Promise<void>;
  readonly cron: string | undefined;
}

function reasonIn(output: object | null): string {
  const message = output && 'message' in output ? output.message : undefined;
  return typeof message === 'string' ? message : 'It ran out of time';
}

@Injectable()
export class Jobs implements BeforeApplicationShutdown {
  private readonly boss: PgBoss;
  private readonly workers = new Map<string, Worker>();
  private isStopping = false;
  private nextStart: NodeJS.Timeout | undefined;

  constructor(
    @InjectConfig() config: Config,
    private readonly db: Db,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(Jobs.name);
    this.boss = new PgBoss({
      connectionString: config.databaseUrl,
      application_name: 'el-marchi-jobs',
      max: 4,
      // The tables are made with the migrations; see `platform/db/migrate.ts`.
      migrate: false,
      createSchema: false,
      useListenNotify: true,
    });
    this.boss.on('error', (error) => {
      this.logger.error({ err: describeError(error) }, 'The job queue has a problem');
    });
  }

  /**
   * The work may be done twice, when the process stops halfway: it must be harmless to repeat.
   */
  handle<Data extends object>(
    job: JobDefinition<Data>,
    work: (data: Data) => Promise<void>,
    options: { readonly cron?: string } = {},
  ): void {
    if (this.workers.has(job.name)) throw new Error(`Two handlers for the job "${job.name}".`);
    this.workers.set(job.name, {
      run: async (data) => work(z.parse(job.schema, data)),
      cron: options.cron,
    });
  }

  /** With `once`, a second job of the same key within that many seconds is dropped. */
  async send<Data extends object>(
    job: JobDefinition<Data>,
    data: Data,
    once?: { readonly key: string; readonly seconds: number },
  ): Promise<void> {
    await this.boss.send(job.name, z.parse(job.schema, data), {
      db: fromDrizzle(this.db.tx, sql),
      ...(once && { singletonKey: once.key, singletonSeconds: once.seconds }),
    });
  }

  /**
   * Without a database the API starts all the same, to say so in its health check, and this
   * tries again.
   */
  async start(): Promise<void> {
    try {
      await this.open();
    } catch (error) {
      this.logger.error(
        { err: describeError(error) },
        'The jobs could not be started; trying again',
      );
      await this.boss.stop({ graceful: false }).catch(() => undefined);
      if (this.isStopping) return;
      this.nextStart = setTimeout(() => void this.start(), START_AGAIN_MS);
      this.nextStart.unref();
    }
  }

  private async open(): Promise<void> {
    await this.boss.start();
    await this.boss.createQueue(DEAD_LETTERS, KEEP_FAILED);
    await this.boss.updateQueue(DEAD_LETTERS, KEEP_FAILED);
    await Promise.all([...this.workers].map(([name, worker]) => this.openQueue(name, worker)));
  }

  private async openQueue(name: string, { run, cron }: Worker): Promise<void> {
    const options = { ...RETRIES, notify: true, deleteAfterSeconds: DAY, deadLetter: DEAD_LETTERS };
    await this.boss.createQueue(name, options);
    // The queue may be from an earlier version, with other numbers.
    await this.boss.updateQueue(name, options);
    await this.boss.work(name, WORKERS, async ([job]) => {
      if (!job) return;
      try {
        await run(job.data);
      } catch (error) {
        const err = describeError(error);
        const facts = { job: name, jobId: job.id, attempt: job.retryCount + 1, err };
        const isLast = job.retryCount >= RETRIES.retryLimit;
        if (isLast) this.logger.error(facts, 'A job failed for the last time');
        else this.logger.warn(facts, 'A job failed');
        // eslint-disable-next-line preserve-caught-error -- what is thrown is stored with the job, and the error itself can hold an address or what was written
        throw new Error(String(err['message'] ?? err['type']));
      }
    });
    if (cron !== undefined) await this.boss.schedule(name, cron, {}, { tz: 'UTC' });
  }

  /** The newest first. */
  async failed(): Promise<FailedJob[]> {
    const found = await this.boss.findJobs(DEAD_LETTERS, { queued: true, limit: MOST_FAILED });
    return found
      .map(({ id, createdOn, sourceName, sourceOutput, sourceRetryCount }) => ({
        id,
        job: sourceName ?? 'unknown',
        reason: reasonIn(sourceOutput),
        tries: (sourceRetryCount ?? 0) + 1,
        failedAt: createdOn.toISOString(),
      }))
      .reverse();
  }

  /** Each goes back to where it failed, with all its tries before it. */
  async retryFailed(ids?: readonly string[]): Promise<number> {
    return this.boss.redrive(DEAD_LETTERS, ids && { ids: [...ids] });
  }

  async forgetFailed(id: string): Promise<boolean> {
    const { affected } = await this.boss.deleteJob(DEAD_LETTERS, id);
    return affected > 0;
  }

  /** Lets the jobs under way finish, while there still is a database to finish them in. */
  async beforeApplicationShutdown(): Promise<void> {
    this.isStopping = true;
    clearTimeout(this.nextStart);
    await this.boss.stop({ graceful: true, timeout: 5000 });
  }
}

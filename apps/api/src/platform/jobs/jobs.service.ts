import { Injectable, type BeforeApplicationShutdown } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { PinoLogger } from 'nestjs-pino';
import { fromDrizzle, PgBoss } from 'pg-boss';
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

/** The polling is for what no notice announces: a job whose next try is due. */
const WORKERS = { batchSize: 1, localConcurrency: 2, notifyPollingIntervalSeconds: 10 } as const;

interface Worker {
  readonly run: (data: unknown) => Promise<void>;
  readonly cron: string | undefined;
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
      run: async (data) => work(job.schema.parse(data)),
      cron: options.cron,
    });
  }

  /** With `once`, a second job of the same key within that many seconds is dropped. */
  async send<Data extends object>(
    job: JobDefinition<Data>,
    data: Data,
    once?: { readonly key: string; readonly seconds: number },
  ): Promise<void> {
    await this.boss.send(job.name, job.schema.parse(data), {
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
    await this.boss.createQueue(DEAD_LETTERS);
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
        this.logger.warn(
          { job: name, jobId: job.id, attempt: job.retryCount + 1, err: describeError(error) },
          'A job failed',
        );
        throw error;
      }
    });
    if (cron !== undefined) await this.boss.schedule(name, cron, {}, { tz: 'UTC' });
  }

  /** Lets the jobs under way finish, while there still is a database to finish them in. */
  async beforeApplicationShutdown(): Promise<void> {
    this.isStopping = true;
    clearTimeout(this.nextStart);
    await this.boss.stop({ graceful: true, timeout: 5000 });
  }
}

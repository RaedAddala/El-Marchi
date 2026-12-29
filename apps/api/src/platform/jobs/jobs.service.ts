import type { FailedJob, Page, PageQuery } from '@el-marchi/contracts';
import { Injectable, type BeforeApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { PinoLogger } from 'nestjs-pino';
import { fromDrizzle, PgBoss } from 'pg-boss';
import * as z from 'zod';
import { InjectConfig, type Config } from '../config/config.js';
import { Db } from '../db/db.js';
import { pageWindow, toPage } from '../db/listing.js';
import { describeError, notFound } from '../http/problem.js';

/** Stored in the database: ids only, never a password, a token or a code. */
export interface JobDefinition<Data extends object> {
  readonly name: string;
  readonly schema: z.core.$ZodType<Data>;
}

const DEAD_LETTERS = 'dead_letters';

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;

const START_AGAIN_MS = 5000;

const RETRIES = {
  retryLimit: 7,
  retryDelay: 30,
  retryBackoff: true,
  retryDelayMax: 60 * MINUTE,
} as const;

const KEEP_FAILED = { retentionSeconds: 30 * DAY } as const;
const MOST_FAILED = 1000;
const REPORT_FAILED = { name: 'report_failed_jobs', schema: z.object({}) };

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
export class Jobs implements OnModuleInit, BeforeApplicationShutdown {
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
      migrate: false,
      createSchema: false,
      useListenNotify: true,
    });
    this.boss.on('error', (error) => {
      this.logger.error({ err: describeError(error) }, 'The job queue has a problem');
    });
  }

  onModuleInit(): void {
    const report = async () => {
      const { length } = await this.failed();
      if (length > 0) this.logger.error({ failedJobs: length }, 'Jobs wait for somebody to look');
    };
    this.handle(REPORT_FAILED, report, { cron: '0 * * * *' });
  }

  /** The work may run twice, so repeating it must be harmless. */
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

  /** The API also starts without a database, so this tries again. */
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

  private async failed(): Promise<FailedJob[]> {
    const found = await this.boss.findJobs(DEAD_LETTERS, { queued: true, limit: MOST_FAILED + 1 });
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

  async listFailed(query: PageQuery): Promise<Page<FailedJob>> {
    const failed = await this.failed();
    const isTotalCapped = failed.length > MOST_FAILED;
    const kept = failed.slice(0, MOST_FAILED);
    const { limit, offset } = pageWindow(query);
    const count = { total: kept.length, ...(isTotalCapped && { isTotalCapped }) };
    return toPage(kept.slice(offset, offset + limit), count, query);
  }

  async retryFailed(ids?: readonly string[]): Promise<void> {
    await this.boss.redrive(DEAD_LETTERS, ids && { ids: [...ids] });
  }

  async forgetFailed(id: string): Promise<void> {
    const { affected } = await this.boss.deleteJob(DEAD_LETTERS, id);
    if (affected === 0) throw notFound();
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.isStopping = true;
    clearTimeout(this.nextStart);
    await this.boss.stop({ graceful: true, timeout: 5000 });
  }
}

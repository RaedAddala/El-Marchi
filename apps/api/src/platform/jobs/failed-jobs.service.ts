import { PROBLEM_CODES, type FailedJob, type Page, type PageQuery } from '@el-marchi/contracts';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import * as z from 'zod';
import { pageWindow, toPage } from '../db/listing.js';
import { ProblemException } from '../http/problem.js';
import { defineJob } from './job.js';
import { Jobs } from './jobs.service.js';

const reportFailed = defineJob('report_failed_jobs', z.object({}));

@Injectable()
export class FailedJobsService implements OnModuleInit {
  constructor(
    private readonly jobs: Jobs,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(FailedJobsService.name);
  }

  onModuleInit(): void {
    const report = async () => {
      const { length } = await this.jobs.failed();
      if (length > 0) this.logger.error({ failedJobs: length }, 'Jobs wait for somebody to look');
    };
    this.jobs.handle(reportFailed, report, { cron: '0 * * * *' });
  }

  async list(query: PageQuery): Promise<Page<FailedJob>> {
    const failed = await this.jobs.failed();
    const { limit, offset } = pageWindow(query);
    return toPage(failed.slice(offset, offset + limit), { total: failed.length }, query);
  }

  async retry(ids?: readonly string[]): Promise<number> {
    return this.jobs.retryFailed(ids);
  }

  async forget(id: string): Promise<void> {
    if (!(await this.jobs.forgetFailed(id))) {
      throw new ProblemException(404, PROBLEM_CODES.notFound);
    }
  }
}

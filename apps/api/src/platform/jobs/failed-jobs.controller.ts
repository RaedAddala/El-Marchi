import {
  failedJobSchema,
  pageQuerySchema,
  pageSchema,
  retriedJobsSchema,
  retryJobsSchema,
  type FailedJob,
  type Page,
  type PageQuery,
  type RetriedJobs,
  type RetryJobs,
} from '@el-marchi/contracts';
import { Controller, Delete, Get, Post } from '@nestjs/common';
import { Require } from '../auth/access.js';
import { Returns, ReturnsNothing } from '../http/response.js';
import { IdParam, ValidBody, ValidQuery } from '../http/validation.js';
import { FailedJobsService } from './failed-jobs.service.js';

@Controller('jobs/failed')
export class FailedJobsController {
  constructor(private readonly failed: FailedJobsService) {}

  @Get()
  @Require('read', 'Job')
  @Returns(pageSchema(failedJobSchema))
  list(@ValidQuery(pageQuerySchema) query: PageQuery): Promise<Page<FailedJob>> {
    return this.failed.list(query);
  }

  @Post('retry')
  @Require('update', 'Job')
  @Returns(retriedJobsSchema)
  async retry(@ValidBody(retryJobsSchema) { ids }: RetryJobs): Promise<RetriedJobs> {
    return { retried: await this.failed.retry(ids) };
  }

  @Delete(':id')
  @Require('delete', 'Job')
  @ReturnsNothing()
  async forget(@IdParam() id: string): Promise<void> {
    await this.failed.forget(id);
  }
}

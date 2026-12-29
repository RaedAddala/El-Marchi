import {
  failedJobSchema,
  pageQuerySchema,
  pageSchema,
  retryJobsSchema,
  type FailedJob,
  type Page,
  type PageQuery,
  type RetryJobs,
} from '@el-marchi/contracts';
import { Controller, Delete, Get, Post } from '@nestjs/common';
import { Require } from '../auth/access.js';
import { Returns, ReturnsNothing } from '../http/response.js';
import { IdParam, ValidBody, ValidQuery } from '../http/validation.js';
import { Jobs } from './jobs.service.js';

@Controller('jobs/failed')
export class FailedJobsController {
  constructor(private readonly jobs: Jobs) {}

  @Get()
  @Require('read', 'Job')
  @Returns(pageSchema(failedJobSchema))
  list(@ValidQuery(pageQuerySchema) query: PageQuery): Promise<Page<FailedJob>> {
    return this.jobs.listFailed(query);
  }

  @Post('retry')
  @Require('update', 'Job')
  @ReturnsNothing()
  async retry(@ValidBody(retryJobsSchema) { ids }: RetryJobs): Promise<void> {
    await this.jobs.retryFailed(ids);
  }

  @Delete(':id')
  @Require('delete', 'Job')
  @ReturnsNothing()
  async forget(@IdParam() id: string): Promise<void> {
    await this.jobs.forgetFailed(id);
  }
}

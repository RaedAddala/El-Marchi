import { Module } from '@nestjs/common';
import { FailedJobsController } from './failed-jobs.controller.js';
import { FailedJobsService } from './failed-jobs.service.js';
import { Jobs } from './jobs.service.js';

@Module({
  controllers: [FailedJobsController],
  providers: [FailedJobsService, Jobs],
  exports: [Jobs],
})
export class JobsModule {}

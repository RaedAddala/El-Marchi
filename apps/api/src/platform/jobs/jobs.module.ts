import { Module } from '@nestjs/common';
import { FailedJobsController } from './failed-jobs.controller.js';
import { Jobs } from './jobs.service.js';

@Module({
  controllers: [FailedJobsController],
  providers: [Jobs],
  exports: [Jobs],
})
export class JobsModule {}

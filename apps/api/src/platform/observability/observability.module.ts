import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { HttpLogger } from 'pino-http';
import { CONFIG } from '../config/config.js';
import { StorageModule } from '../storage/storage.module.js';
import { ClientErrorsController } from './client-errors.controller.js';
import { HealthController } from './health.controller.js';
import { HealthService } from './health.service.js';
import { createHttpLogger, HTTP_LOGGER } from './logging.js';

@Module({
  imports: [
    StorageModule,
    LoggerModule.forRootAsync({
      providers: [{ provide: HTTP_LOGGER, inject: [CONFIG], useFactory: createHttpLogger }],
      inject: [HTTP_LOGGER],
      useFactory: (http: HttpLogger) => ({ pinoHttp: { logger: http.logger }, useExisting: true }),
    }),
  ],
  controllers: [ClientErrorsController, HealthController],
  providers: [HealthService],
})
export class ObservabilityModule {}

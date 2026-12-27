import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { HttpLogger } from 'pino-http';
import { CONFIG } from '../config/config.js';
import { HealthController } from './health.controller.js';
import { HealthService } from './health.service.js';
import { createHttpLogger, HTTP_LOGGER } from './logging.js';

@Module({
  imports: [
    LoggerModule.forRootAsync({
      providers: [{ provide: HTTP_LOGGER, inject: [CONFIG], useFactory: createHttpLogger }],
      inject: [HTTP_LOGGER],
      useFactory: (http: HttpLogger) => ({ pinoHttp: { logger: http.logger }, useExisting: true }),
    }),
  ],
  controllers: [HealthController],
  providers: [HealthService],
})
export class ObservabilityModule {}

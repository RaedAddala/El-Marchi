import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { LoggerModule } from 'nestjs-pino';
import type { HttpLogger } from 'pino-http';
import { CONFIG } from '../config/config.js';
import { DatabaseHealthIndicator } from './database.health.js';
import { HealthController } from './health.controller.js';
import { createHttpLogger, HTTP_LOGGER } from './logging.js';

@Module({
  imports: [
    LoggerModule.forRootAsync({
      providers: [{ provide: HTTP_LOGGER, inject: [CONFIG], useFactory: createHttpLogger }],
      inject: [HTTP_LOGGER],
      // The request logger is mounted by the bootstrap; the module only makes its
      // logger, with the request's id, available to the code that handles the request.
      useFactory: (http: HttpLogger) => ({ pinoHttp: { logger: http.logger }, useExisting: true }),
    }),
    TerminusModule.forRoot({ errorLogStyle: 'json' }),
  ],
  controllers: [HealthController],
  providers: [DatabaseHealthIndicator],
})
export class ObservabilityModule {}

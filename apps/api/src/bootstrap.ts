import { VersioningType, type NestApplicationOptions } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import type { HttpLogger } from 'pino-http';
import { AppModule } from './app.module.js';
import { CONFIG, type Config } from './platform/config/config.js';
import { notFoundFallback } from './platform/http/problem.filter.js';
import { assignRequestId } from './platform/http/request-id.js';
import { Jobs } from './platform/jobs/jobs.service.js';
import { HTTP_LOGGER } from './platform/observability/logging.js';
import { serveLocalMedia } from './platform/storage/local.driver.js';

// eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- NestJS documents a plain object here
export const NEST_OPTIONS: NestApplicationOptions = {
  bufferLogs: true,
  abortOnError: false,
  bodyParser: false,
  // Webhook signatures are over the raw bytes.
  rawBody: true,
  // `/products/by-slug/:slug` must win over `/products/:id/publish`, whatever the order.
  routeResolutionStrategy: 'specificity',
  routeConflictPolicy: { duplicate: 'error' },
};

export async function configureApp(app: NestExpressApplication): Promise<void> {
  const config = app.get<Config>(CONFIG);

  app.useLogger(app.get(Logger));
  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');
  // Express would answer 304 to responses marked `no-store`.
  app.disable('etag');

  app.use(assignRequestId);
  app.use(app.get<HttpLogger>(HTTP_LOGGER));
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { 'default-src': ["'none'"], 'frame-ancestors': ["'none'"] },
      },
      crossOriginResourcePolicy: { policy: 'same-origin' },
      referrerPolicy: { policy: 'no-referrer' },
      strictTransportSecurity: { maxAge: 31_536_000, includeSubDomains: false },
    }),
  );
  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.setHeader('Cache-Control', 'no-store');
    next();
  });
  if (config.storage.driver === 'local') serveLocalMedia(app, config.storage.root);
  app.useBodyParser('json', { limit: '100kb' });

  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  // Without a list NestJS also catches the signals that report a crash.
  app.enableShutdownHooks(['SIGTERM', 'SIGINT']);

  await app.init();
  await app.get(Jobs).start();
  app.use(notFoundFallback);
}

export async function createApp(): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, NEST_OPTIONS);
  await configureApp(app);
  return app;
}

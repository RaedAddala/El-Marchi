import { VersioningType, type NestApplicationOptions } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import type { HttpLogger } from 'pino-http';
import { AppModule } from './app.module.js';
import { CONFIG, type Config } from './platform/config/config.js';
import {
  API_DEFAULT_VERSION,
  API_PREFIX,
  HELMET_OPTIONS,
  JSON_BODY_LIMIT,
  noStoreByDefault,
} from './platform/http/defaults.js';
import { notFoundFallback } from './platform/http/problem.filter.js';
import { assignRequestId } from './platform/http/request-id.js';
import { Jobs } from './platform/jobs/jobs.service.js';
import { HTTP_LOGGER } from './platform/observability/logging.js';
import { mountLocalMedia } from './platform/storage/local-media.js';

// The options type is a class, but the framework documents passing a plain object.
// eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment
export const NEST_OPTIONS: NestApplicationOptions = {
  bufferLogs: true,
  // The caller reports a failed start.
  abortOnError: false,
  bodyParser: false,
  // The signature of a webhook is over the bytes that were sent.
  rawBody: true,
  // A literal segment is matched before a parameter, wherever the two routes were declared:
  // `/products/by-slug/:slug` is never taken for `/products/:id/publish`.
  routeResolutionStrategy: 'specificity',
  // Two routes with one address stop the start, instead of one hiding the other.
  routeConflictPolicy: { duplicate: 'error' },
};

/** The order of the steps is the order in which a request passes through them. */
export async function configureApp(app: NestExpressApplication): Promise<void> {
  const config = app.get<Config>(CONFIG);

  app.useLogger(app.get(Logger));
  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');
  // A tag on every answer made Express reply 304 to responses that are marked `no-store`.
  app.disable('etag');

  app.use(assignRequestId);
  app.use(app.get<HttpLogger>(HTTP_LOGGER));
  app.use(helmet(HELMET_OPTIONS));
  app.use(noStoreByDefault);
  if (config.storage.driver === 'local') mountLocalMedia(app, config.storage.root);
  app.useBodyParser('json', { limit: JSON_BODY_LIMIT });

  app.setGlobalPrefix(API_PREFIX);
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: API_DEFAULT_VERSION });
  // With no list the framework would also catch the signals that report a crash.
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

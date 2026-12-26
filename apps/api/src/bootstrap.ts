import { VersioningType, type NestApplicationOptions } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import type { HttpLogger } from 'pino-http';
import { AppModule } from './app.module.js';
import { CONFIG, type Config } from './platform/config/config.js';
import { mountApiDocs } from './platform/http/api-docs.js';
import {
  API_DEFAULT_VERSION,
  API_PREFIX,
  HELMET_OPTIONS,
  JSON_BODY_LIMIT,
  noStoreByDefault,
} from './platform/http/defaults.js';
import { notFoundFallback } from './platform/http/problem.filter.js';
import { assignRequestId } from './platform/http/request-id.js';
import { HTTP_LOGGER } from './platform/observability/logging.js';

/** How the framework creates the application, whatever its root module is. */
// The options type is a class, but the framework documents passing a plain object.
// eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment
export const NEST_OPTIONS: NestApplicationOptions = {
  // Hold what is logged while starting until the structured logger takes over.
  bufferLogs: true,
  // A failed start is thrown to the caller, which reports it, instead of ending the process here.
  abortOnError: false,
  // Only JSON bodies are read, and only up to a limit; see configureApp.
  bodyParser: false,
  // A literal path segment is matched before a parameter, wherever the two
  // routes were declared: `/products/by-slug/:slug` is never taken for
  // `/products/:id/publish`, nor `/products/featured` for an id.
  routeResolutionStrategy: 'specificity',
};

/**
 * Sets up and starts a created application: everything about how the API
 * behaves over HTTP that is not a route. The order of the steps is the order
 * in which a request passes through them.
 */
export async function configureApp(app: NestExpressApplication): Promise<void> {
  const config = app.get<Config>(CONFIG);

  app.useLogger(app.get(Logger));
  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');
  // No `ETag` unless a route asks for one with `@PublicCache`: a tag on every
  // answer made Express reply 304 to responses that are marked `no-store`.
  app.disable('etag');

  app.use(assignRequestId);
  app.use(app.get<HttpLogger>(HTTP_LOGGER));
  if (config.env === 'development') mountApiDocs(app);
  app.use(helmet(HELMET_OPTIONS));
  app.use(noStoreByDefault);
  app.useBodyParser('json', { limit: JSON_BODY_LIMIT });

  app.setGlobalPrefix(API_PREFIX);
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: API_DEFAULT_VERSION });
  // The two signals a process manager stops a server with. With no list the
  // framework would also catch the ones that report a crash or mean something else.
  app.enableShutdownHooks(['SIGTERM', 'SIGINT']);

  await app.init();
  // After every route, so it answers only what none of them claimed.
  app.use(notFoundFallback);
}

/** Builds the application as it runs in production, without opening a port. */
export async function createApp(): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, NEST_OPTIONS);
  await configureApp(app);
  return app;
}

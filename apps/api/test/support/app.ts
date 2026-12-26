import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent.js';
import { vi } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp, NEST_OPTIONS } from '../../src/bootstrap.js';
import { ENV_VARIABLES } from '../../src/platform/config/env.schema.js';
import { createTestDatabase, type TestDatabase } from './postgres.js';

type EnvName = (typeof ENV_VARIABLES)[number];
export type TestEnv = Partial<Record<EnvName, string>>;

/** A complete, valid environment. A test overrides what it is about. */
export const BASE_ENV = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  STORE_NAME: 'Test Store',
  STORE_CURRENCY: 'EUR',
  STORE_COUNTRY: 'FR',
  STORE_LOCALES: 'ar,fr,en',
  STORE_DEFAULT_LOCALE: 'fr',
} as const satisfies TestEnv;

/**
 * Replaces the API's whole environment with `env`. Nothing leaks in from the
 * developer's shell or `.env`: a variable that is not given is not set.
 */
export function useEnv(env: TestEnv): void {
  for (const name of ENV_VARIABLES) vi.stubEnv(name, env[name]);
}

export interface TestApp {
  readonly app: NestExpressApplication;
  readonly database: TestDatabase;
  /** A supertest agent bound to the application. */
  readonly http: TestAgent;
  /** Stops the application and removes its database. */
  close(): Promise<void>;
}

export interface TestAppOptions {
  /** Variables to set on top of {@link BASE_ENV}; `undefined` unsets one. */
  readonly env?: Readonly<Partial<Record<EnvName, string | undefined>>>;
  /** Routes that exist only in this test, mounted next to the real ones. */
  readonly controllers?: Type<unknown>[];
  /** Start on this database instead of a fresh clone of the migrated template. */
  readonly database?: TestDatabase;
}

/**
 * Starts the real application, set up exactly as in production, on a database
 * of its own. Test routes can be added; nothing of the application is replaced.
 */
export async function startTestApp(options: TestAppOptions = {}): Promise<TestApp> {
  const database = options.database ?? (await createTestDatabase());
  const env: Record<string, string | undefined> = {
    ...BASE_ENV,
    DATABASE_URL: database.url,
    ...options.env,
  };
  useEnv(env);

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
    controllers: options.controllers ?? [],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>(NEST_OPTIONS);
  await configureApp(app);

  return {
    app,
    database,
    http: request(app.getHttpServer()),
    close: async () => {
      await app.close();
      await database.drop();
      vi.unstubAllEnvs();
    },
  };
}

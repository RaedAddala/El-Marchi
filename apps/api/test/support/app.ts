import { CSRF_HEADER, CSRF_HEADER_VALUE } from '@el-marchi/contracts';
import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent.js';
import { vi } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp, NEST_OPTIONS } from '../../src/bootstrap.js';
import { ENV_VARIABLES } from '../../src/platform/config/env.schema.js';
import { createTestDatabase, type TestDatabase } from './postgres.js';

type EnvName = (typeof ENV_VARIABLES)[number];
type TestEnv = Partial<Record<EnvName, string>>;

export const BASE_ENV = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  PUBLIC_ORIGIN: 'http://localhost:4200',
  APP_SECRET: 'a secret for tests that is long enough',
  STORE_NAME: 'Test Store',
  STORE_CURRENCY: 'EUR',
  STORE_COUNTRY: 'FR',
  STORE_TIME_ZONE: 'Europe/Paris',
  STORE_LOCALES: 'ar,fr,en',
  STORE_DEFAULT_LOCALE: 'fr',
} as const satisfies TestEnv;

export function useEnv(env: TestEnv): void {
  for (const name of ENV_VARIABLES) vi.stubEnv(name, env[name]);
}

export interface TestApp {
  readonly app: NestExpressApplication;
  readonly database: TestDatabase;
  readonly storageRoot: string;
  readonly http: TestAgent;
  browser(): TestAgent;
  close(): Promise<void>;
}

const OWN_PAGE_HEADERS = {
  'Sec-Fetch-Site': 'same-origin',
  [CSRF_HEADER]: CSRF_HEADER_VALUE,
} as const;

function fromOwnPages(app: NestExpressApplication): TestAgent {
  return request.agent(app.getHttpServer()).set(OWN_PAGE_HEADERS);
}

interface TestAppOptions {
  readonly env?: Readonly<Partial<Record<EnvName, string | undefined>>>;
  readonly controllers?: Type<unknown>[];
  readonly database?: TestDatabase;
}

export async function startTestApp(options: TestAppOptions = {}): Promise<TestApp> {
  const database = options.database ?? (await createTestDatabase());
  const storageRoot = await mkdtemp(join(tmpdir(), 'el-marchi-storage-'));
  const env: Record<string, string | undefined> = {
    ...BASE_ENV,
    DATABASE_URL: database.url,
    STORAGE_LOCAL_ROOT: storageRoot,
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
    storageRoot,
    http: fromOwnPages(app),
    browser: () => fromOwnPages(app),
    close: async () => {
      await app.close();
      await database.drop();
      await rm(storageRoot, { recursive: true, force: true });
      vi.unstubAllEnvs();
    },
  };
}

export async function withApp(
  options: TestAppOptions,
  work: (api: TestApp) => Promise<void>,
): Promise<void> {
  const api = await startTestApp(options);
  try {
    await work(api);
  } finally {
    await api.close();
  }
}

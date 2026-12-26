import { healthSchema, PROBLEM_CODES, problemSchema } from '@el-marchi/contracts';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { runMigrations } from '../src/platform/db/migrate.js';
import { BASE_ENV, useEnv } from './support/app.js';
import { createTestDatabase, runSql, type TestDatabase } from './support/postgres.js';

describe('the application as production builds it, on an empty database', () => {
  let database: TestDatabase;
  let app: NestExpressApplication;

  beforeAll(async () => {
    database = await createTestDatabase({ empty: true });
    await runMigrations(database.url);
    useEnv({ ...BASE_ENV, DATABASE_URL: database.url });
    app = await createApp();
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
    vi.unstubAllEnvs();
  });

  it('created its tables by running the migrations', async () => {
    const tables = await runSql<{ table_name: string }>(
      database.url,
      `select table_name from information_schema.tables where table_schema = 'public'`,
    );

    expect(tables.map((row) => row.table_name)).toEqual(['settings']);
  });

  it('finds nothing left to do when the migrations run again', async () => {
    await runMigrations(database.url);

    const applied = await runSql<{ applied: number }>(
      database.url,
      'select count(*)::int as applied from drizzle.__drizzle_migrations',
    );
    expect(applied).toEqual([{ applied: 1 }]);
  });

  it('serves', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/health').expect(200);

    expect(healthSchema.parse(response.body)).toEqual({ status: 'ok' });
  });

  it('has no documentation page outside development', async () => {
    const page = await request(app.getHttpServer()).get('/api/docs').expect(404);
    await request(app.getHttpServer()).get('/api/docs/openapi.json').expect(404);

    expect(problemSchema.parse(page.body).code).toBe(PROBLEM_CODES.notFound);
  });
});

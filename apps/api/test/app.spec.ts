import { healthSchema } from '@el-marchi/contracts';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { runMigrations } from '../src/platform/db/migrate.js';
import { BASE_ENV, useEnv } from './support/app.js';
import { createTestDatabase, runSql, type TestDatabase } from './support/postgres.js';

describe('the application as production builds it, on an empty database', () => {
  let database: TestDatabase;
  let app: NestExpressApplication;
  let storageRoot: string;

  beforeAll(async () => {
    database = await createTestDatabase({ empty: true });
    await runMigrations(database.url);
    storageRoot = await mkdtemp(join(tmpdir(), 'el-marchi-storage-'));
    useEnv({ ...BASE_ENV, DATABASE_URL: database.url, STORAGE_LOCAL_ROOT: storageRoot });
    app = await createApp();
  });

  afterAll(async () => {
    await app.close();
    await database.drop();
    await rm(storageRoot, { recursive: true, force: true });
    vi.unstubAllEnvs();
  });

  it('created its tables by running the migrations', async () => {
    const tables = await runSql<{ table_name: string }>(
      database.url,
      `select table_name from information_schema.tables where table_schema = 'public'`,
    );

    expect(tables.map((row) => row.table_name)).toEqual(
      expect.arrayContaining(['media', 'settings']),
    );
  });

  it('finds nothing left to do when the migrations run again', async () => {
    await runMigrations(database.url);

    const applied = await runSql<{ applied: number }>(
      database.url,
      'select count(*)::int as applied from drizzle.__drizzle_migrations',
    );
    const migrations = await readdir(new URL('../drizzle', import.meta.url));
    expect(applied).toEqual([{ applied: migrations.length }]);
  });

  it('serves', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);

    expect(healthSchema.parse(response.body)).toEqual({ status: 'ok' });
  });
});

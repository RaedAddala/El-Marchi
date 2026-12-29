import { healthSchema } from '@el-marchi/contracts';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { runMigrations } from '../src/platform/db/migrate.js';
import { BASE_ENV, useEnv } from './support/app.js';
import { createTestDatabase } from './support/postgres.js';

it('serves as production builds it, on a database migrated from empty', async () => {
  const database = await createTestDatabase({ empty: true });
  const storageRoot = await mkdtemp(join(tmpdir(), 'el-marchi-storage-'));
  try {
    await runMigrations(database.url);
    useEnv({ ...BASE_ENV, DATABASE_URL: database.url, STORAGE_LOCAL_ROOT: storageRoot });
    const app = await createApp();
    try {
      const response = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);
      expect(healthSchema.parse(response.body)).toEqual({ status: 'ok' });
    } finally {
      await app.close();
    }
  } finally {
    await database.drop();
    await rm(storageRoot, { recursive: true, force: true });
    vi.unstubAllEnvs();
  }
});

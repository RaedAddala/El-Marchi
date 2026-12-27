import { healthSchema, PROBLEM_CODES, problemSchema } from '@el-marchi/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp, type TestApp } from './support/app.js';

describe('GET /api/v1/health/ready', () => {
  let api: TestApp;

  beforeAll(async () => {
    api = await startTestApp();
  });

  afterAll(async () => {
    await api.close();
  });

  it('answers ok when the database and the file storage answer, and forbids caching', async () => {
    const response = await api.http.get('/api/v1/health/ready').expect(200);

    expect(healthSchema.parse(response.body)).toEqual({ status: 'ok' });
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('exists only under the versioned prefix', async () => {
    await api.http.get('/api/health').expect(404);
    await api.http.get('/health').expect(404);
  });

  it('is not rate limited, so a probe is never turned away', async () => {
    const response = await api.http.get('/api/v1/health/ready').expect(200);

    expect(response.headers['x-ratelimit-limit']).toBeUndefined();
  });
});

describe('GET /api/v1/health/ready without a database', () => {
  let api: TestApp;

  beforeAll(async () => {
    // Port 9 is the discard port: nothing answers there.
    api = await startTestApp({ env: { DATABASE_URL: 'postgres://nobody@127.0.0.1:9/nothing' } });
  });

  afterAll(async () => {
    await api.close();
  });

  it('starts all the same, and answers 503 without saying why', async () => {
    const response = await api.http.get('/api/v1/health/ready').expect(503);

    const problem = problemSchema.parse(response.body);
    expect(problem.code).toBe(PROBLEM_CODES.serviceUnavailable);
    expect(JSON.stringify(response.body)).not.toMatch(/database|ECONNREFUSED|127\.0\.0\.1/i);
  });

  it('is alive, so nobody starts it again for that', async () => {
    await api.http.get('/api/v1/health/live').expect(200);
  });
});

describe('GET /api/v1/health/ready without usable file storage', () => {
  let api: TestApp;

  beforeAll(async () => {
    // A path below a file can never be a folder.
    api = await startTestApp({ env: { STORAGE_LOCAL_ROOT: '/dev/null/storage' } });
  });

  afterAll(async () => {
    await api.close();
  });

  it('answers 503 without saying why, although the database answers', async () => {
    const response = await api.http.get('/api/v1/health/ready').expect(503);

    const problem = problemSchema.parse(response.body);
    expect(problem.code).toBe(PROBLEM_CODES.serviceUnavailable);
    expect(JSON.stringify(response.body)).not.toMatch(/storage|ENOTDIR|dev\/null/i);
  });
});

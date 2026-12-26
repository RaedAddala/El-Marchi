import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { describeApi } from '../src/platform/http/api-description.js';
import { startTestApp, type TestApp } from './support/app.js';

describe('API documentation in development', () => {
  let api: TestApp;

  beforeAll(async () => {
    api = await startTestApp({ env: { NODE_ENV: 'development' } });
  });

  afterAll(async () => {
    await api.close();
  });

  it('serves a page to browse the description', async () => {
    const response = await api.http.get('/api/docs').expect(200);

    expect(response.headers['content-type']).toContain('text/html');
    expect(response.text).toContain('/api/docs/openapi.json');
  });

  it('serves the description of its routes', async () => {
    const response = await api.http.get('/api/docs/openapi.json').expect(200);

    expect(response.body).toEqual(JSON.parse(JSON.stringify(describeApi(api.app))));
    expect(response.body).toHaveProperty(['paths', '/api/v1/health', 'get', 'operationId']);
  });
});

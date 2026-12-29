import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StorageService } from '../src/platform/storage/storage.service.js';
import { startTestApp, withApp, type TestApp } from './support/app.js';
import { filesOf } from './support/storage.js';

const CONTENT = Buffer.from('stored once, read many times');

describe('storage', () => {
  let api: TestApp;
  let storage: StorageService;
  let files: ReturnType<typeof filesOf>;
  const newKey = () => `test/${randomUUID()}.bin`;

  beforeAll(async () => {
    api = await startTestApp();
    storage = api.app.get(StorageService);
    files = filesOf(api);
  });

  afterAll(async () => {
    await api.close();
  });

  it('keeps what was put and hands it back unchanged', async () => {
    const key = newKey();
    expect(await files.exists(key)).toBe(false);

    await storage.put(key, CONTENT, 'application/octet-stream');

    expect(await files.exists(key)).toBe(true);
    expect(await files.read(key)).toEqual(CONTENT);
    await storage.delete(key);
  });

  it('removes a file, and does not mind removing one that is not there', async () => {
    const key = newKey();
    await storage.put(key, CONTENT, 'application/octet-stream');

    await storage.delete(key);
    await storage.delete(key);

    expect(await files.exists(key)).toBe(false);
  });

  it('names the address a browser reads a key from', () => {
    expect(storage.publicUrl('ab/abcdef-480.webp')).toBe('/media/ab/abcdef-480.webp');
    expect(storage.publicUrl('a folder/é.webp')).toBe('/media/a%20folder/%C3%A9.webp');
  });

  it('reports that it can be used', async () => {
    await expect(storage.check()).resolves.toBeUndefined();
  });
});

it('says so when a bucket cannot be reached', async () => {
  const env = {
    STORAGE_DRIVER: 's3',
    S3_ENDPOINT: 'http://127.0.0.1:9',
    S3_REGION: 'us-east-1',
    S3_BUCKET: 'nothing',
    S3_ACCESS_KEY_ID: 'nobody',
    S3_SECRET_ACCESS_KEY: 'nothing',
    S3_PUBLIC_URL: 'https://files.example.test',
  };
  await withApp({ env }, async (api) => {
    await expect(api.app.get(StorageService).check()).rejects.toThrow(/could not be reached/);
  });
});

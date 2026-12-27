import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StorageService } from '../src/platform/storage/storage.service.js';
import { startTestApp, type TestApp } from './support/app.js';
import { describeS3Object, DRIVERS, filesOf, prepareStore } from './support/storage.js';

const CONTENT = Buffer.from('stored once, read many times');

describe.each(DRIVERS)('storage on the $name driver', (driver) => {
  describe.skipIf(driver.env === undefined)('', () => {
    let api: TestApp;
    let storage: StorageService;
    let files: ReturnType<typeof filesOf>;
    const newKey = () => `test/${randomUUID()}.bin`;

    beforeAll(async () => {
      await prepareStore(driver);
      api = await startTestApp({ env: driver.env ?? {} });
      storage = api.app.get(StorageService);
      files = filesOf(api);
    });

    afterAll(async () => {
      await api.close();
    });

    it('is the driver the environment selects', async () => {
      const key = newKey();
      await storage.put(key, CONTENT, 'application/octet-stream');

      if (driver.name === 'local') {
        expect(await readFile(join(api.storageRoot, key))).toEqual(CONTENT);
      } else {
        expect((await describeS3Object(driver, key)).ContentLength).toBe(CONTENT.byteLength);
      }
      await storage.delete(key);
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

    it('keeps an empty file, and hands it back empty', async () => {
      const key = newKey();
      await storage.put(key, new Uint8Array(), 'application/octet-stream');

      expect(await files.read(key)).toHaveLength(0);
      await storage.delete(key);
    });

    it('names the address a browser reads a key from', () => {
      expect(storage.publicUrl('ab/abcdef-480.webp')).toBe(
        `${driver.publicBase}/ab/abcdef-480.webp`,
      );
      expect(storage.publicUrl('a folder/é.webp')).toBe(
        `${driver.publicBase}/a%20folder/%C3%A9.webp`,
      );
    });

    it('reports that it can be used', async () => {
      await expect(storage.check()).resolves.toBeUndefined();
    });

    it.skipIf(driver.name !== 's3')(
      'tells the bucket the type of a file and that it never changes',
      async () => {
        const key = newKey();
        await storage.put(key, CONTENT, 'image/webp');

        const object = await describeS3Object(driver, key);

        expect(object.ContentType).toBe('image/webp');
        expect(object.CacheControl).toBe('public, max-age=31536000, immutable');
        await storage.delete(key);
      },
    );
  });
});

describe('storage that cannot be used', () => {
  it('says so: a folder that cannot exist', async () => {
    const api = await startTestApp({ env: { STORAGE_LOCAL_ROOT: '/dev/null/storage' } });
    try {
      await expect(api.app.get(StorageService).check()).rejects.toThrow();
    } finally {
      await api.close();
    }
  });

  it('says so: a bucket nothing answers for', async () => {
    const api = await startTestApp({
      env: {
        STORAGE_DRIVER: 's3',
        S3_ENDPOINT: 'http://127.0.0.1:9',
        S3_REGION: 'us-east-1',
        S3_BUCKET: 'nothing',
        S3_ACCESS_KEY_ID: 'nobody',
        S3_SECRET_ACCESS_KEY: 'nothing',
        S3_PUBLIC_URL: 'https://files.example.test',
      },
    });
    try {
      await expect(api.app.get(StorageService).check()).rejects.toThrow(/could not be reached/);
    } finally {
      await api.close();
    }
  });

  const s3 = DRIVERS.find((driver) => driver.name === 's3')?.env;

  it.skipIf(s3 === undefined).each([
    ['a key the service does not know', { S3_ACCESS_KEY_ID: 'nobody' }, /403/],
    ['a bucket the service does not have', { S3_BUCKET: 'el-marchi-no-such-bucket' }, /404/],
  ])('says so, and why: %s', async (_what, change, reason) => {
    const api = await startTestApp({ env: { ...s3, ...change } });
    try {
      await expect(api.app.get(StorageService).check()).rejects.toThrow(reason);
    } finally {
      await api.close();
    }
  });
});

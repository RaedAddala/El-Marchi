import { PROBLEM_CONTENT_TYPE, problemSchema } from '@el-marchi/contracts';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MediaService } from '../src/platform/storage/media.service.js';
import { StorageService } from '../src/platform/storage/storage.service.js';
import { startTestApp, type TestApp } from './support/app.js';
import { picture } from './support/images.js';

describe('GET /media/<key>, the files of the local storage driver', () => {
  let api: TestApp;
  let variant: { url: string; key: string };
  let file: Buffer;

  beforeAll(async () => {
    api = await startTestApp();
    const media = await api.app
      .get(MediaService)
      .create({ bytes: await picture(900, 600), ownerId: null });
    const widest = media.variants.at(-1);
    if (!widest) throw new Error('The image has no variant');
    variant = { url: widest.url, key: widest.url.slice('/media/'.length) };
    file = await readFile(join(api.storageRoot, variant.key));
  });

  afterAll(async () => {
    await api.close();
  });

  it('sends the file at the address the image names, as what it is', async () => {
    const response = await api.http.get(variant.url).responseType('blob').expect(200);

    expect(variant.url).toMatch(/^\/media\//);
    expect(response.headers['content-type']).toBe('image/webp');
    expect(response.headers['content-length']).toBe(String(file.byteLength));
    expect(response.body).toEqual(file);
  });

  it('lets a browser and a proxy keep it for a year without asking again', async () => {
    const response = await api.http.get(variant.url).expect(200);

    expect(response.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(response.headers['etag']).toBeTruthy();
    expect(response.headers['last-modified']).toBeTruthy();
  });

  it('carries the security headers of every other answer', async () => {
    const response = await api.http.get(variant.url).expect(200);

    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['cross-origin-resource-policy']).toBe('same-origin');
    expect(response.headers['x-request-id']).toBeTruthy();
  });

  it('answers a HEAD with the headers alone', async () => {
    const response = await api.http.head(variant.url).expect(200);

    expect(response.headers['content-length']).toBe(String(file.byteLength));
    expect(response.headers['content-type']).toBe('image/webp');
  });

  it('answers 304 to whoever already has the file', async () => {
    const first = await api.http.get(variant.url).expect(200);

    const byTag = await api.http
      .get(variant.url)
      .set('If-None-Match', String(first.headers['etag']))
      .expect(304);
    await api.http
      .get(variant.url)
      .set('If-Modified-Since', String(first.headers['last-modified']))
      .expect(304);

    expect(byTag.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(byTag.text).toBe('');
  });

  it('sends the part of the file that is asked for', async () => {
    const response = await api.http
      .get(variant.url)
      .set('Range', 'bytes=10-109')
      .responseType('blob')
      .expect(206);

    expect(response.headers['accept-ranges']).toBe('bytes');
    expect(response.headers['content-range']).toBe(`bytes 10-109/${file.byteLength}`);
    expect(response.body).toEqual(file.subarray(10, 110));
  });

  it('answers a part that lies outside the file with a problem that names the size', async () => {
    const response = await api.http
      .get(variant.url)
      .set('Range', `bytes=${file.byteLength + 10}-`)
      .expect(416);

    expect(response.headers['content-type']).toContain(PROBLEM_CONTENT_TYPE);
    expect(response.headers['content-range']).toBe(`bytes */${file.byteLength}`);
    expect(problemSchema.parse(response.body)).toMatchObject({ status: 416, code: 'bad_request' });
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['etag']).toBeUndefined();
    expect(response.headers['last-modified']).toBeUndefined();
  });

  it('answers 412 when the file is not the one the client expects', async () => {
    const response = await api.http.get(variant.url).set('If-Match', '"another"').expect(412);

    expect(problemSchema.parse(response.body)).toMatchObject({ code: 'precondition_failed' });
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('answers what is not stored like any unknown path, and lets nobody cache that', async () => {
    const response = await api.http.get('/media/ab/nothing-160.webp').expect(404);

    expect(response.headers['content-type']).toContain(PROBLEM_CONTENT_TYPE);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(problemSchema.parse(response.body)).toMatchObject({
      status: 404,
      code: 'not_found',
      instance: '/media/ab/nothing-160.webp',
    });
    expect(response.body).toHaveProperty('requestId', response.headers['x-request-id']);
  });

  it('serves nothing from outside its folder', async () => {
    const outside = `${basename(api.storageRoot)}-outside.txt`;
    const neighbour = join(api.storageRoot, '..', outside);
    await writeFile(neighbour, 'not for anyone');
    const folder = variant.key.split('/')[0] ?? '';

    for (const path of [
      `/media/../${outside}`,
      `/media/%2e%2e/${outside}`,
      `/media/..%2f${outside}`,
      `/media/${folder}/../../${outside}`,
      '/media/%2e%2e%2f%2e%2e%2f%2e%2e%2f%2e%2e%2fetc%2fpasswd',
      '/media//etc/passwd',
    ]) {
      const response = await api.http.get(path);
      expect([path, response.status]).toEqual([path, 404]);
      expect(response.text).not.toContain('not for anyone');
    }
    await rm(neighbour);
  });

  it('serves neither a folder nor a hidden file', async () => {
    const folder = variant.key.split('/')[0] ?? '';
    await mkdir(join(api.storageRoot, '.hidden'));
    await writeFile(join(api.storageRoot, '.hidden', 'file.txt'), 'hidden');
    await writeFile(join(api.storageRoot, '.env'), 'hidden');

    for (const path of ['/media', '/media/', `/media/${folder}`, `/media/${folder}/`]) {
      const response = await api.http.get(path);
      expect([path, response.status, response.headers['location']]).toEqual([path, 404, undefined]);
    }
    await api.http.get('/media/.env').expect(404);
    await api.http.get('/media/.hidden/file.txt').expect(404);
  });

  it('answers a path that cannot be decoded with a problem', async () => {
    const response = await api.http.get('/media/%E0%A4%A').expect(400);

    expect(problemSchema.parse(response.body)).toMatchObject({ code: 'bad_request' });
  });

  it('only reads: every other method finds nothing', async () => {
    for (const method of ['post', 'put', 'patch', 'delete'] as const) {
      const response = await api.http[method](variant.url);
      expect([method, response.status]).toEqual([method, 404]);
      expect(problemSchema.parse(response.body).code).toBe('not_found');
    }
    await api.http.get(variant.url).expect(200);
  });

  it('is no route of the API: outside its prefix and its versions', async () => {
    await api.http.get(`/api/v1${variant.url}`).expect(404);
    await api.http.get(`/api${variant.url}`).expect(404);
  });

  it('does not count against the rate limit of the API', async () => {
    const response = await api.http.get(variant.url).expect(200);

    expect(response.headers['x-ratelimit-limit']).toBeUndefined();
  });
});

describe('GET /media/<key> with the S3 driver', () => {
  it('does not exist: browsers read from the bucket', async () => {
    const api = await startTestApp({
      env: {
        STORAGE_DRIVER: 's3',
        S3_REGION: 'us-east-1',
        S3_BUCKET: 'shop',
        S3_ACCESS_KEY_ID: 'key',
        S3_SECRET_ACCESS_KEY: 'secret',
        S3_PUBLIC_URL: 'https://cdn.example.test/',
      },
    });
    try {
      await writeFile(join(api.storageRoot, 'left-over.webp'), 'from another time');

      const response = await api.http.get('/media/left-over.webp').expect(404);

      expect(problemSchema.parse(response.body).code).toBe('not_found');
      expect(api.app.get(StorageService).publicUrl('ab/cd-160.webp')).toBe(
        'https://cdn.example.test/ab/cd-160.webp',
      );
    } finally {
      await api.close();
    }
  });
});

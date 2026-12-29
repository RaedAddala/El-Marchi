import { problemSchema } from '@el-marchi/contracts';
import { eq } from 'drizzle-orm';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Db } from '../src/platform/db/db.js';
import { media } from '../src/platform/storage/media.schema.js';
import { MediaService } from '../src/platform/storage/media.service.js';
import { startTestApp, type TestApp } from './support/app.js';
import { picture } from './support/images.js';

describe('GET /media/<key>, the files of the local storage driver', () => {
  let api: TestApp;
  let variant: { url: string; key: string };

  beforeAll(async () => {
    api = await startTestApp();
    const images = api.app.get(MediaService);
    const { id } = await images.create(await picture(900, 600));
    const { key, widths, hasAvif } = media;
    const [row] = await api.app
      .get(Db)
      .tx.select({ key, widths, hasAvif })
      .from(media)
      .where(eq(media.id, id));
    const widest = row && images.describe(row).variants.at(-1);
    if (!widest) throw new Error('The image has no variant');
    variant = { url: widest.url, key: widest.url.slice('/media/'.length) };
  });

  afterAll(async () => {
    await api.close();
  });

  it('serves a stored file without counting it against the rate limit of the API', async () => {
    const response = await api.http.get(variant.url).expect(200);

    expect(response.headers['x-ratelimit-limit']).toBeUndefined();
  });

  it('answers what is not stored like any unknown path, and lets nobody cache that', async () => {
    const response = await api.http.get('/media/ab/nothing-160.webp').expect(404);

    expect(response.headers['cache-control']).toBe('no-store');
    expect(problemSchema.parse(response.body).code).toBe('not_found');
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
});

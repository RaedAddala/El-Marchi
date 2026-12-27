import { MAX_IMAGE_BYTES, MAX_IMAGE_PIXELS } from '@el-marchi/contracts';
import { eq } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as z from 'zod';
import { Db } from '../src/platform/db/db.js';
import { ProblemException } from '../src/platform/http/problem.js';
import { defineJob } from '../src/platform/jobs/job.js';
import { Jobs } from '../src/platform/jobs/jobs.service.js';
import { MediaService, type Media } from '../src/platform/storage/media.service.js';
import { media as storedMedia } from '../src/platform/storage/media.schema.js';
import { StorageService } from '../src/platform/storage/storage.service.js';
import { startTestApp, type TestApp } from './support/app.js';
import {
  brokenJpeg,
  hugeBitmap,
  inspect,
  oversizeJpeg,
  photographTakenSideways,
  PHOTOGRAPHER,
  picture,
  SVG_FILE,
  TEXT_FILE,
} from './support/images.js';
import { runSql } from './support/postgres.js';
import { DRIVERS, filesOf, prepareStore } from './support/storage.js';

const OWNER = '0199c0de-0000-7000-8000-00000000000a';

describe.each(DRIVERS)('images on the $name driver', (driver) => {
  describe.skipIf(driver.env === undefined)('', () => {
    let api: TestApp;
    let images: MediaService;
    let files: ReturnType<typeof filesOf>;
    let db: Db;

    const allExist = async (media: Media) =>
      Promise.all(media.variants.map((variant) => files.exists(files.keyOf(variant))));
    const recorded = async (media: Media) => {
      const [row] = await runSql(api.database.url, `select * from media where id = '${media.id}'`);
      return row;
    };
    const rowsOf = ({ id }: Media) =>
      db.tx.select({ id: storedMedia.id }).from(storedMedia).where(eq(storedMedia.id, id));
    const rowCount = async () => {
      const [row] = await runSql<{ count: number }>(
        api.database.url,
        'select count(*)::int as count from media',
      );
      return row?.count;
    };
    const refusal = async (bytes: Uint8Array) => {
      const error: unknown = await images.create({ bytes, ownerId: null }).catch((e: unknown) => e);
      if (!(error instanceof ProblemException)) throw new Error('The upload was not refused');
      return { status: error.getStatus(), code: error.code, params: error.details.params };
    };

    beforeAll(async () => {
      await prepareStore(driver);
      api = await startTestApp({ env: driver.env ?? {} });
      images = api.app.get(MediaService);
      files = filesOf(api);
      db = api.app.get(Db);
    });

    afterAll(async () => {
      await api.close();
    });

    describe('storing an upload', () => {
      it('keeps the picture at three widths, each stored with the size that is recorded', async () => {
        const upload = await picture(1600, 1000);

        const media = await images.create({ bytes: upload, ownerId: OWNER });

        expect(media.variants.map(({ width, height }) => [width, height])).toEqual([
          [160, 100],
          [480, 300],
          [1200, 750],
        ]);
        for (const variant of media.variants) {
          const file = await files.read(files.keyOf(variant));
          expect(await inspect(file)).toMatchObject({
            format: 'webp',
            width: variant.width,
            height: variant.height,
          });
          expect(variant.url.startsWith(`${driver.publicBase}/`)).toBe(true);
        }
        await images.delete(media.id);
      });

      it('adds the same picture as AVIF a little later, and deletes both', async () => {
        const media = await images.create({ bytes: await picture(300, 200), ownerId: null });
        expect(media.variants.map(({ avifUrl }) => avifUrl)).toEqual([null, null]);

        const described = async () => {
          const [row] = await db.tx.select().from(storedMedia).where(eq(storedMedia.id, media.id));
          if (!row) throw new Error('The row is gone');
          return images.describe(row).variants.map(({ avifUrl }) => avifUrl);
        };
        await expect.poll(described, { timeout: 10_000 }).not.toContain(null);
        const keys = (await described()).map((url) => files.keyOf({ url: url ?? '' }));
        const made = await Promise.all(keys.map(async (key) => inspect(await files.read(key))));
        expect(made).toMatchObject([
          { format: 'heif', width: 160, hasMetadata: false },
          { format: 'heif', width: 300, hasMetadata: false },
        ]);

        await images.delete(media.id);
        await expect
          .poll(() => Promise.all(keys.map((key) => files.exists(key))))
          .toEqual([false, false]);
      });

      it('records what was uploaded: its size in pixels, its checksum, its owner', async () => {
        const upload = await picture(600, 400, 'png');

        const media = await images.create({ bytes: upload, ownerId: OWNER });

        expect([media.width, media.height]).toEqual([600, 400]);
        const stored = await Promise.all(media.variants.map((v) => files.read(files.keyOf(v))));
        const sizes = stored.map((file) => file.byteLength);
        expect(await recorded(media)).toMatchObject({
          mime: 'image/webp',
          owner_id: OWNER,
          checksum: createHash('sha256').update(upload).digest('hex'),
          size: sizes.reduce((total, size) => total + size, 0),
          variants: media.variants.map(({ width, height }, index) => ({
            width,
            height,
            size: sizes[index],
          })),
        });
        await images.delete(media.id);
      });

      it.each(['jpeg', 'png', 'webp', 'avif'] as const)('accepts %s', async (format) => {
        const media = await images.create({
          bytes: await picture(200, 120, format),
          ownerId: null,
        });

        expect(media.variants.map((variant) => variant.width)).toEqual([160, 200]);
        await images.delete(media.id);
      });

      it('never enlarges: a narrow picture is kept at its own width and at the widths below it', async () => {
        const narrow = await images.create({ bytes: await picture(300, 200), ownerId: null });
        const tiny = await images.create({ bytes: await picture(100, 80), ownerId: null });
        const exact = await images.create({ bytes: await picture(480, 480), ownerId: null });

        expect(narrow.variants.map((variant) => variant.width)).toEqual([160, 300]);
        expect(tiny.variants.map(({ width, height }) => [width, height])).toEqual([[100, 80]]);
        expect(exact.variants.map((variant) => variant.width)).toEqual([160, 480]);
        await Promise.all([narrow, tiny, exact].map((media) => images.delete(media.id)));
      });

      it('turns a photograph upright and leaves out who took it and where', async () => {
        const upload = await photographTakenSideways(400, 300);
        expect(upload.includes(PHOTOGRAPHER)).toBe(true);

        const media = await images.create({ bytes: upload, ownerId: null });

        expect([media.width, media.height]).toEqual([300, 400]);
        for (const variant of media.variants) {
          const file = await files.read(files.keyOf(variant));
          expect(await inspect(file)).toMatchObject({ hasMetadata: false });
          expect(file.includes(PHOTOGRAPHER)).toBe(false);
        }
        expect(media.variants.at(-1)).toMatchObject({ width: 300, height: 400 });
        await images.delete(media.id);
      });

      it('gives two uploads of the same picture files of their own', async () => {
        const upload = await picture(200, 200);

        const first = await images.create({ bytes: upload, ownerId: null });
        const second = await images.create({ bytes: upload, ownerId: null });

        expect(second.id).not.toBe(first.id);
        const keys = [...first.variants, ...second.variants].map((variant) => variant.url);
        expect(new Set(keys).size).toBe(keys.length);

        await images.delete(first.id);
        await expect.poll(() => allExist(first)).toEqual([false, false]);
        expect(await allExist(second)).toEqual([true, true]);
        await images.delete(second.id);
      });

      it('names a file after what is in it, never after its row', async () => {
        const media = await images.create({ bytes: await picture(200, 200), ownerId: null });

        const { checksum } = (await recorded(media)) as { checksum: string };
        const [first = { url: '' }] = media.variants;
        const start = `${checksum.slice(0, 2)}/${checksum.slice(0, 32)}-`;
        expect(files.keyOf(first).startsWith(start)).toBe(true);
        expect(files.keyOf(first).slice(start.length)).toMatch(/^[0-9a-f]{16}-160\.webp$/);
        expect(first.url).not.toContain(media.id);
        await images.delete(media.id);
      });
    });

    describe('refusing an upload', () => {
      it('refuses a text file, whatever it is called: the type is read from the content', async () => {
        expect(await refusal(TEXT_FILE)).toEqual({
          status: 415,
          code: 'unsupported_media_type',
          params: { accepted: 'image/jpeg, image/png, image/webp, image/avif' },
        });
      });

      it.each([
        ['an image of a type that is not accepted', () => picture(60, 40, 'gif')],
        ['a drawing that can carry a script', () => Promise.resolve(SVG_FILE)],
        ['an empty file', () => Promise.resolve(Buffer.alloc(0))],
      ])('refuses %s', async (_what, make) => {
        expect(await refusal(await make())).toMatchObject({ status: 415 });
      });

      it('refuses a file over the size limit', async () => {
        expect(await refusal(await oversizeJpeg())).toEqual({
          status: 413,
          code: 'payload_too_large',
          params: { maxBytes: MAX_IMAGE_BYTES },
        });
      });

      it('refuses a small file that unpacks into an enormous picture', async () => {
        const bitmap = await hugeBitmap();
        expect(bitmap.byteLength).toBeLessThan(MAX_IMAGE_BYTES / 10);

        expect(await refusal(bitmap)).toEqual({
          status: 400,
          code: 'image_too_many_pixels',
          params: { maxPixels: MAX_IMAGE_PIXELS },
        });
      });

      it('refuses a file that starts like an image and is not one', async () => {
        expect(await refusal(await brokenJpeg())).toMatchObject({
          status: 400,
          code: 'invalid_image',
        });
      });

      it('keeps nothing of an upload it refused', async () => {
        const before = await rowCount();

        await refusal(TEXT_FILE);
        await refusal(await brokenJpeg());

        expect(await rowCount()).toBe(before);
      });
    });

    describe('deleting', () => {
      it('removes the row and every file of it', async () => {
        const media = await images.create({ bytes: await picture(1300, 900), ownerId: null });
        expect(await allExist(media)).toEqual([true, true, true]);

        await images.delete(media.id);

        expect(await rowsOf(media)).toEqual([]);
        await expect.poll(() => allExist(media)).toEqual([false, false, false]);
      });

      it('removes files that no row knows of, once they are a day old, and nothing else', async () => {
        const storage = api.app.get(StorageService);
        const lost = `ab/${'c'.repeat(32)}-${'d'.repeat(16)}-160.webp`;
        const fresh = lost.replace('ab/', 'ac/');
        const foreign = 'ab/of-somebody-else.webp';
        const kept = await images.create({ bytes: await picture(200, 200), ownerId: null });
        for (const key of [lost, fresh, foreign]) {
          await storage.put(key, await picture(10, 10, 'webp'), 'image/webp');
        }
        const now = new Date();
        vi.spyOn(storage, 'writtenAt').mockImplementation((key) =>
          Promise.resolve(key === fresh ? now : new Date(0)),
        );

        await api.app.get(Jobs).send(defineJob('media_sweep', z.object({})), {});

        await expect.poll(() => files.exists(lost)).toBe(false);
        expect(await Promise.all([fresh, foreign].map((key) => files.exists(key)))).toEqual([
          true,
          true,
        ]);
        expect(await allExist(kept)).toEqual([true, true]);
        vi.restoreAllMocks();
        await Promise.all([fresh, foreign].map((key) => storage.delete(key)));
        await images.delete(kept.id);
      });

      it('does not mind an image that is not there', async () => {
        await expect(images.delete(OWNER)).resolves.toBeUndefined();
      });

      it('removes the files only once the transaction around it has committed', async () => {
        const media = await images.create({ bytes: await picture(200, 200), ownerId: null });

        await db.transaction(async () => {
          await images.delete(media.id);
          expect(await rowsOf(media)).toEqual([]);
          expect(await allExist(media)).toEqual([true, true]);
        });

        await expect.poll(() => allExist(media)).toEqual([false, false]);
      });

      it('keeps row and files when the transaction around it rolls back', async () => {
        const media = await images.create({ bytes: await picture(200, 200), ownerId: null });

        await expect(
          db.transaction(async () => {
            await images.delete(media.id);
            throw new Error('the rest of the change failed');
          }),
        ).rejects.toThrow('the rest of the change failed');

        expect(await rowsOf(media)).toHaveLength(1);
        expect(await allExist(media)).toEqual([true, true]);
        await images.delete(media.id);
      });
    });
  });
});

describe('images when the storage cannot be written', () => {
  it('leaves no file behind when one of them fails while the others are still being written', async () => {
    const api = await startTestApp();
    try {
      const storage = api.app.get(StorageService);
      const put = storage.put.bind(storage);
      const written: string[] = [];
      vi.spyOn(storage, 'put')
        .mockRejectedValueOnce(new Error('the disk is full'))
        .mockImplementation(async (key, bytes, type) => {
          await setTimeout(100);
          await put(key, bytes, type);
          written.push(key);
        });

      await expect(
        api.app.get(MediaService).create({ bytes: await picture(1300, 900), ownerId: null }),
      ).rejects.toThrow('the disk is full');
      // Long enough for a write that nobody waited for to end.
      await setTimeout(400);

      expect(written).toHaveLength(2);
      expect(await Promise.all(written.map((key) => filesOf(api).exists(key)))).toEqual([
        false,
        false,
      ]);
      expect(await runSql(api.database.url, 'select 1 from media')).toEqual([]);
    } finally {
      vi.restoreAllMocks();
      await api.close();
    }
  });

  it('fails the upload and records nothing', async () => {
    const api = await startTestApp({ env: { STORAGE_LOCAL_ROOT: '/dev/null/storage' } });
    try {
      const images = api.app.get(MediaService);

      await expect(
        images.create({ bytes: await picture(200, 200), ownerId: null }),
      ).rejects.toThrow();

      expect(await runSql(api.database.url, 'select 1 from media')).toEqual([]);
    } finally {
      await api.close();
    }
  });
});

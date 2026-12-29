import { MAX_IMAGE_BYTES, MAX_IMAGE_PIXELS } from '@el-marchi/contracts';
import { eq } from 'drizzle-orm';
import { setTimeout } from 'node:timers/promises';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as z from 'zod';
import { Db } from '../src/platform/db/db.js';
import { ProblemException } from '../src/platform/http/problem.js';
import { Jobs } from '../src/platform/jobs/jobs.service.js';
import { MediaService } from '../src/platform/storage/media.service.js';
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
import { filesOf } from './support/storage.js';

describe('images', () => {
  let api: TestApp;
  let images: MediaService;
  let files: ReturnType<typeof filesOf>;
  let db: Db;

  const stored = async (bytes: Uint8Array) => {
    const { id } = await images.create(bytes);
    const [row] = await db.tx.select().from(storedMedia).where(eq(storedMedia.id, id));
    if (!row) throw new Error('The upload was not stored');
    return { id, variants: images.describe(row).variants };
  };
  type Stored = Awaited<ReturnType<typeof stored>>;
  const allExist = async (media: Stored) =>
    Promise.all(media.variants.map((variant) => files.exists(files.keyOf(variant))));
  const rowsOf = ({ id }: Stored) =>
    db.tx.select({ id: storedMedia.id }).from(storedMedia).where(eq(storedMedia.id, id));
  const refusal = async (bytes: Uint8Array) => {
    const error: unknown = await images.create(bytes).catch((e: unknown) => e);
    if (!(error instanceof ProblemException)) throw new Error('The upload was not refused');
    return { status: error.getStatus(), code: error.code, params: error.details.params };
  };

  beforeAll(async () => {
    api = await startTestApp();
    images = api.app.get(MediaService);
    files = filesOf(api);
    db = api.app.get(Db);
  });

  afterAll(async () => {
    await api.close();
  });

  describe('storing an upload', () => {
    it('keeps the picture at three widths, each in the size its name says', async () => {
      const upload = await picture(1600, 1000);

      const media = await stored(upload);

      expect(media.variants.map(({ width }) => width)).toEqual([160, 480, 1200]);
      const made = media.variants.map(async (file) => inspect(await files.read(files.keyOf(file))));
      expect(await Promise.all(made)).toMatchObject([
        { format: 'webp', width: 160, height: 100 },
        { format: 'webp', width: 480, height: 300 },
        { format: 'webp', width: 1200, height: 750 },
      ]);
      await images.delete(media.id);
    });

    it('adds the same picture as AVIF a little later, and deletes both', async () => {
      const media = await stored(await picture(300, 200));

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

    it('never enlarges: a narrow picture is kept at its own width and at the widths below it', async () => {
      const narrow = await stored(await picture(300, 200));
      const tiny = await stored(await picture(100, 80));
      const exact = await stored(await picture(480, 480));

      expect(narrow.variants.map((variant) => variant.width)).toEqual([160, 300]);
      expect(tiny.variants.map((variant) => variant.width)).toEqual([100]);
      expect(exact.variants.map((variant) => variant.width)).toEqual([160, 480]);
      await Promise.all([narrow, tiny, exact].map((media) => images.delete(media.id)));
    });

    it('turns a photograph upright and leaves out who took it and where', async () => {
      const upload = await photographTakenSideways(400, 300);
      expect(upload.includes(PHOTOGRAPHER)).toBe(true);

      const media = await stored(upload);

      for (const variant of media.variants) {
        const file = await files.read(files.keyOf(variant));
        const { width, height, hasMetadata } = await inspect(file);
        expect(hasMetadata).toBe(false);
        expect(height).toBeGreaterThan(width);
        expect(file.includes(PHOTOGRAPHER)).toBe(false);
      }
      await images.delete(media.id);
    });

    it('gives two uploads of the same picture files of their own', async () => {
      const upload = await picture(200, 200);

      const first = await stored(upload);
      const second = await stored(upload);

      expect(second.id).not.toBe(first.id);
      const keys = [...first.variants, ...second.variants].map((variant) => variant.url);
      expect(new Set(keys).size).toBe(keys.length);

      await images.delete(first.id);
      await expect.poll(() => allExist(first)).toEqual([false, false]);
      expect(await allExist(second)).toEqual([true, true]);
      await images.delete(second.id);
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
  });

  describe('deleting', () => {
    it('removes files that no row knows of, once they are a day old, and nothing else', async () => {
      const storage = api.app.get(StorageService);
      const lost = `ab/${'c'.repeat(48)}-160.webp`;
      const fresh = lost.replace('ab/', 'ac/');
      const foreign = 'ab/of-somebody-else.webp';
      const kept = await stored(await picture(200, 200));
      for (const key of [lost, fresh, foreign]) {
        await storage.put(key, await picture(10, 10, 'webp'), 'image/webp');
      }
      const now = new Date();
      vi.spyOn(storage, 'writtenAt').mockImplementation((key) =>
        Promise.resolve(key === fresh ? now : new Date(0)),
      );

      await api.app.get(Jobs).send({ name: 'media_sweep', schema: z.object({}) }, {});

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

    it('removes the files only once the transaction around it has committed', async () => {
      const media = await stored(await picture(200, 200));

      await db.transaction(async () => {
        await images.delete(media.id);
        expect(await rowsOf(media)).toEqual([]);
        expect(await allExist(media)).toEqual([true, true]);
      });

      await expect.poll(() => allExist(media)).toEqual([false, false]);
    });

    it('keeps row and files when the transaction around it rolls back', async () => {
      const media = await stored(await picture(200, 200));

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

      await expect(api.app.get(MediaService).create(await picture(1300, 900))).rejects.toThrow(
        'the disk is full',
      );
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
});

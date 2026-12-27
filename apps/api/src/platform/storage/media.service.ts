import { Injectable, type OnModuleInit } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { PinoLogger } from 'nestjs-pino';
import { createHash, randomBytes } from 'node:crypto';
import * as z from 'zod';
import { Db } from '../db/db.js';
import { describeError } from '../http/problem.js';
import { defineJob } from '../jobs/job.js';
import { Jobs } from '../jobs/jobs.service.js';
import { prepareImage, toAvif } from './images.js';
import { media } from './media.schema.js';
import { StorageService } from './storage.service.js';

export interface Media {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly variants: { width: number; height: number; url: string; avifUrl: string | null }[];
}

type MediaRow = typeof media.$inferSelect;

const KEY_RANDOM_BYTES = 8;
const KEY_CHECKSUM_LENGTH = 32;

/** Nine milliseconds for the largest upload allowed (measured), so it is not worth a thread. */
function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * The random part gives each upload files of its own. Never the row's id: it says when the row
 * was made.
 */
function newKey(checksum: string): string {
  const random = randomBytes(KEY_RANDOM_BYTES).toString('hex');
  return `${checksum.slice(0, 2)}/${checksum.slice(0, KEY_CHECKSUM_LENGTH)}-${random}`;
}

const FORMATS = ['webp', 'avif'] as const;

const fileKey = (key: string, width: number, format: (typeof FORMATS)[number] = 'webp'): string =>
  `${key}-${width}.${format}`;

/** Whatever else lies in the storage is none of ours. */
const OUR_FILE = /^(?<key>[\da-f]{2}\/[\da-f]{32}-[\da-f]{16})-\d+\.(?:webp|avif)$/;

/** By then an upload under way has its row, or never gets one. */
const DAY_MS = 24 * 60 * 60 * 1000;

const REMOVE_FILES = defineJob('remove_files', z.object({ keys: z.array(z.string()) }));
const MAKE_AVIF = defineJob('make_avif', z.object({ id: z.uuid() }));
const SWEEP = defineJob('media_sweep', z.object({}));

@Injectable()
export class MediaService implements OnModuleInit {
  constructor(
    private readonly db: Db,
    private readonly jobs: Jobs,
    private readonly storage: StorageService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(MediaService.name);
  }

  onModuleInit(): void {
    this.jobs.handle(REMOVE_FILES, async ({ keys }) => {
      await Promise.all(keys.map((key) => this.storage.delete(key)));
    });
    this.jobs.handle(MAKE_AVIF, ({ id }) => this.addAvif(id));
    this.jobs.handle(SWEEP, () => this.sweep(), { cron: '17 4 * * 1' });
  }

  /**
   * The files are written before the row. When a transaction around it rolls back they stay
   * behind, harmless.
   */
  async create(upload: { bytes: Uint8Array; ownerId: string | null }): Promise<Media> {
    const image = await prepareImage(upload.bytes);
    const checksum = sha256(upload.bytes);
    const key = newKey(checksum);
    const variants = image.variants.map(({ width, height, bytes }) => ({
      width,
      height,
      size: bytes.byteLength,
    }));
    const keys = variants.map((variant) => fileKey(key, variant.width));

    try {
      // Every write has ended, well or not, before a failure is acted on: one
      // still under way would put its file back after the clean-up below.
      const writes = await Promise.allSettled(
        image.variants.map((variant) =>
          this.storage.put(fileKey(key, variant.width), variant.bytes, 'image/webp'),
        ),
      );
      const failed = writes.find((write) => write.status === 'rejected');
      if (failed) throw failed.reason;
      const row = await this.db.transaction(async () => {
        const [added] = await this.db.tx
          .insert(media)
          .values({
            key,
            mime: 'image/webp',
            size: variants.reduce((total, variant) => total + variant.size, 0),
            width: image.width,
            height: image.height,
            checksum,
            variants,
            ownerId: upload.ownerId,
          })
          .returning();
        if (!added) throw new Error('The media row was not returned');
        await this.jobs.send(MAKE_AVIF, { id: added.id });
        return added;
      });
      return { id: row.id, ...this.describe(row) };
    } catch (error) {
      await this.removeFiles(keys);
      throw error;
    }
  }

  async delete(id: string): Promise<void> {
    const [row] = await this.db.tx.delete(media).where(eq(media.id, id)).returning();
    if (!row) return;
    const keys = row.variants.flatMap(({ width }) =>
      FORMATS.map((format) => fileKey(row.key, width, format)),
    );
    await this.jobs.send(REMOVE_FILES, { keys });
  }

  private async addAvif(id: string): Promise<void> {
    const [row] = await this.db.tx.select().from(media).where(eq(media.id, id));
    if (!row || row.hasAvif) return;
    const keys: string[] = [];
    for (const { width } of row.variants) {
      const key = fileKey(row.key, width, 'avif');
      /* eslint-disable no-await-in-loop -- one after the other leaves the processor to visitors */
      const avif = await toAvif(await this.storage.read(fileKey(row.key, width)));
      await this.storage.put(key, avif, 'image/avif');
      /* eslint-enable no-await-in-loop */
      keys.push(key);
    }
    const kept = await this.db.tx
      .update(media)
      .set({ hasAvif: true })
      .where(eq(media.id, id))
      .returning({ id: media.id });
    // Deleted in the meantime, and its files perhaps before these were written.
    if (kept.length === 0) await this.removeFiles(keys);
  }

  /** Removes files without a row, which a crash or a rollback leaves behind, and makes up for missing AVIF. */
  private async sweep(): Promise<void> {
    await this.storage.check();
    for await (const keys of this.storage.pages()) {
      const files = keys.flatMap((file) => {
        const key = OUR_FILE.exec(file)?.groups?.['key'];
        return key === undefined ? [] : [{ file, key }];
      });
      const wanted = sql.param([...new Set(files.map(({ key }) => key))]);
      const rows = await this.db.tx
        .select({ key: media.key })
        .from(media)
        .where(sql`${media.key} = any(${wanted}::text[])`);
      const known = new Set(rows.map(({ key }) => key));
      const orphans = files.filter(({ key }) => !known.has(key)).map(({ file }) => file);
      const old: string[] = [];
      for (const file of orphans) {
        // eslint-disable-next-line no-await-in-loop -- there are few
        const age = Date.now() - (await this.storage.writtenAt(file)).getTime();
        if (age > DAY_MS) old.push(file);
      }
      await this.removeFiles(old);
      if (old.length > 0) this.logger.info({ files: old.length }, 'Removed files without a row');
    }
    const without = await this.db.tx
      .select({ id: media.id })
      .from(media)
      .where(eq(media.hasAvif, false));
    // eslint-disable-next-line no-await-in-loop -- as above
    for (const { id } of without) await this.jobs.send(MAKE_AVIF, { id });
  }

  /** A file that cannot be removed is left behind and logged; nothing refers to it any more. */
  private async removeFiles(keys: readonly string[]): Promise<void> {
    const outcomes = await Promise.allSettled(keys.map((key) => this.storage.delete(key)));
    for (const [index, outcome] of outcomes.entries()) {
      if (outcome.status === 'fulfilled') continue;
      this.logger.warn(
        { key: keys[index], err: describeError(outcome.reason) },
        'A stored file could not be removed and is left behind',
      );
    }
  }

  describe(
    row: Pick<MediaRow, 'key' | 'width' | 'height' | 'variants' | 'hasAvif'>,
  ): Omit<Media, 'id'> {
    return {
      width: row.width,
      height: row.height,
      variants: row.variants.map(({ width, height }) => ({
        width,
        height,
        url: this.storage.publicUrl(fileKey(row.key, width)),
        avifUrl: row.hasAvif ? this.storage.publicUrl(fileKey(row.key, width, 'avif')) : null,
      })),
    };
  }
}

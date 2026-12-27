import { Injectable, type OnModuleInit } from '@nestjs/common';
import { eq, inArray } from 'drizzle-orm';
import { PinoLogger } from 'nestjs-pino';
import { createHash, randomBytes } from 'node:crypto';
import * as z from 'zod';
import { Db } from '../db/db.js';
import { describeError } from '../http/problem.js';
import { defineJob } from '../jobs/job.js';
import { Jobs } from '../jobs/jobs.service.js';
import { prepareImage, STORED_IMAGE_EXTENSION, STORED_IMAGE_TYPE } from './images.js';
import { media } from './media.schema.js';
import { StorageService } from './storage.service.js';

export interface Media {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly variants: readonly { width: number; height: number; url: string }[];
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

const variantKey = (key: string, width: number): string =>
  `${key}-${width}.${STORED_IMAGE_EXTENSION}`;

const REMOVE_FILES = defineJob('remove_files', z.object({ keys: z.array(z.string()) }));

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
    const keys = variants.map((variant) => variantKey(key, variant.width));

    try {
      // Every write has ended, well or not, before a failure is acted on: one
      // still under way would put its file back after the clean-up below.
      const writes = await Promise.allSettled(
        image.variants.map((variant) =>
          this.storage.put(variantKey(key, variant.width), variant.bytes, STORED_IMAGE_TYPE),
        ),
      );
      const failed = writes.find((write) => write.status === 'rejected');
      if (failed) throw failed.reason;
      const [row] = await this.db.tx
        .insert(media)
        .values({
          key,
          mime: STORED_IMAGE_TYPE,
          size: variants.reduce((total, variant) => total + variant.size, 0),
          width: image.width,
          height: image.height,
          checksum,
          variants,
          ownerId: upload.ownerId,
        })
        .returning();
      if (!row) throw new Error('The media row was not returned');
      return this.toMedia(row);
    } catch (error) {
      await this.removeFiles(keys);
      throw error;
    }
  }

  async findMany(ids: readonly string[]): Promise<ReadonlyMap<string, Media>> {
    if (ids.length === 0) return new Map();
    const rows = await this.db.tx
      .select()
      .from(media)
      .where(inArray(media.id, [...new Set(ids)]));
    return new Map(rows.map((row) => [row.id, this.toMedia(row)]));
  }

  async delete(id: string): Promise<void> {
    const [row] = await this.db.tx.delete(media).where(eq(media.id, id)).returning();
    if (!row) return;
    const keys = row.variants.map((variant) => variantKey(row.key, variant.width));
    await this.jobs.send(REMOVE_FILES, { keys });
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

  private toMedia(row: MediaRow): Media {
    return {
      id: row.id,
      width: row.width,
      height: row.height,
      variants: row.variants.map(({ width, height }) => ({
        width,
        height,
        url: this.storage.publicUrl(variantKey(row.key, width)),
      })),
    };
  }
}

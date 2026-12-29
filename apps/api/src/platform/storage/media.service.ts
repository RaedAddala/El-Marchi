import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { Created } from '@el-marchi/contracts';
import { eq, sql } from 'drizzle-orm';
import { PinoLogger } from 'nestjs-pino';
import { randomBytes } from 'node:crypto';
import * as z from 'zod';
import { Db } from '../db/db.js';
import { describeError } from '../http/problem.js';
import { Jobs } from '../jobs/jobs.service.js';
import { prepareImage, toAvif } from './images.js';
import { media } from './media.schema.js';
import { StorageService } from './storage.service.js';

export interface Media {
  readonly variants: { width: number; url: string; avifUrl: string | null }[];
}

type MediaRow = typeof media.$inferSelect;

/** Not the id of the row, which tells when it was made. */
function newKey(): string {
  const random = randomBytes(24).toString('hex');
  return `${random.slice(0, 2)}/${random}`;
}

const FORMATS = ['webp', 'avif'] as const;

const fileKey = (key: string, width: number, format: (typeof FORMATS)[number] = 'webp'): string =>
  `${key}-${width}.${format}`;

const OUR_FILE = /^(?<key>[\da-f]{2}\/[\da-f]{48})-\d+\.(?:webp|avif)$/;

/** By then an upload under way has its row, or never gets one. */
const DAY_MS = 24 * 60 * 60 * 1000;

const REMOVE_FILES = { name: 'remove_files', schema: z.object({ keys: z.array(z.string()) }) };
const MAKE_AVIF = { name: 'make_avif', schema: z.object({ id: z.uuid() }) };
const SWEEP = { name: 'media_sweep', schema: z.object({}) };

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

  /** Files before the row: a rollback leaves only orphans, which the clean-up removes. */
  async create(bytes: Uint8Array): Promise<Created> {
    const files = await prepareImage(bytes);
    const key = newKey();
    const keys = files.map(({ width }) => fileKey(key, width));

    try {
      // Every write must have ended, or a late one would put its file back after the clean-up.
      const writes = await Promise.allSettled(
        files.map((file) => this.storage.put(fileKey(key, file.width), file.bytes, 'image/webp')),
      );
      const failed = writes.find((write) => write.status === 'rejected');
      if (failed) throw failed.reason;
      return await this.db.transaction(async () => {
        const [added] = await this.db.tx
          .insert(media)
          .values({ key, widths: files.map(({ width }) => width) })
          .returning({ id: media.id });
        if (!added) throw new Error('The media row was not returned');
        await this.jobs.send(MAKE_AVIF, { id: added.id });
        return added;
      });
    } catch (error) {
      await this.removeFiles(keys);
      throw error;
    }
  }

  async delete(id: string): Promise<void> {
    const [row] = await this.db.tx
      .delete(media)
      .where(eq(media.id, id))
      .returning({ key: media.key, widths: media.widths });
    if (!row) return;
    const keys = row.widths.flatMap((width) =>
      FORMATS.map((format) => fileKey(row.key, width, format)),
    );
    await this.jobs.send(REMOVE_FILES, { keys });
  }

  private async addAvif(id: string): Promise<void> {
    const [row] = await this.db.tx
      .select({ key: media.key, widths: media.widths, hasAvif: media.hasAvif })
      .from(media)
      .where(eq(media.id, id));
    if (!row || row.hasAvif) return;
    const keys: string[] = [];
    for (const width of row.widths) {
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
    // Deleted meanwhile, perhaps before these files were written.
    if (kept.length === 0) await this.removeFiles(keys);
  }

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

  describe(row: Pick<MediaRow, 'key' | 'widths' | 'hasAvif'>): Media {
    return {
      variants: row.widths.map((width) => ({
        width,
        url: this.storage.publicUrl(fileKey(row.key, width)),
        avifUrl: row.hasAvif ? this.storage.publicUrl(fileKey(row.key, width, 'avif')) : null,
      })),
    };
  }
}

import { Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { PinoLogger } from 'nestjs-pino';
import * as z from 'zod';
import { Db } from '../db/db.js';
import type { Setting } from './setting.js';
import { settings } from './settings.schema.js';

/** Read from the database every time, so a change takes effect at once on every instance. */
@Injectable()
export class SettingsService {
  constructor(
    private readonly db: Db,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(SettingsService.name);
  }

  async get<Value>(setting: Setting<Value>): Promise<Value> {
    const [row] = await this.db.tx
      .select({ value: settings.value })
      .from(settings)
      .where(eq(settings.key, setting.key));
    if (!row) return setting.defaultValue;

    const stored = z.safeParse(setting.schema, row.value);
    if (stored.success) return stored.data;

    // The set of allowed values changed after this one was stored.
    this.logger.warn({ key: setting.key }, 'Stored setting is no longer valid; using its default');
    return setting.defaultValue;
  }

  async set<Value>(setting: Setting<Value>, value: Value, updatedBy: string | null): Promise<void> {
    const valid = z.parse(setting.schema, value);
    await this.db.tx
      .insert(settings)
      .values({ key: setting.key, value: valid, updatedBy })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value: valid, updatedBy, updatedAt: sql`now()` },
      });
  }
}

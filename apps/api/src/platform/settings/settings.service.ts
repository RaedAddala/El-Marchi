import { Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { PinoLogger } from 'nestjs-pino';
import { Db } from '../db/db.js';
import type { Setting } from './setting.js';
import { settings } from './settings.schema.js';

/**
 * Reads and changes runtime settings. A setting nobody has changed has its
 * default value and no row. Reads go to the database every time, so a change
 * takes effect at once on every instance and rolls back with its transaction.
 */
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

    const stored = setting.schema.safeParse(row.value);
    if (stored.success) return stored.data;

    // The set of allowed values changed after this one was stored.
    this.logger.warn({ key: setting.key }, 'Stored setting is no longer valid; using its default');
    return setting.defaultValue;
  }

  /**
   * Stores a new value. `updatedBy` is the id of the user making the change,
   * or null when the application itself does.
   */
  async set<Value>(setting: Setting<Value>, value: Value, updatedBy: string | null): Promise<void> {
    const valid = setting.schema.parse(value);
    await this.db.tx
      .insert(settings)
      .values({ key: setting.key, value: valid, updatedBy })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value: valid, updatedBy, updatedAt: sql`now()` },
      });
  }
}

import { CACHE_MANAGER, type Cache } from '@nestjs/cache-manager';
import { Inject, Injectable } from '@nestjs/common';
import { Db } from '../../platform/db/db.js';

/** What every visitor is shown the same. Never a price that is charged, or who may do what. */
@Injectable()
export class CatalogCache {
  constructor(
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    private readonly db: Db,
  ) {}

  /** Those who ask at the same time wait for one answer. The key has to name the language. */
  async read<Answer>(key: string, work: () => Promise<Answer>): Promise<Answer> {
    return this.cache.wrap(key, work);
  }

  /** Forgets everything, and only once the change is certain. */
  async change<Result>(work: () => Promise<Result>): Promise<Result> {
    const result = await this.db.transaction(work);
    await this.cache.clear();
    return result;
  }
}

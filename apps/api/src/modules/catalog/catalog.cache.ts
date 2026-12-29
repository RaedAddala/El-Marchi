import { Injectable } from '@nestjs/common';
import { Db } from '../../platform/db/db.js';

const KEPT_FOR_MS = 60_000;
const MOST_ENTRIES = 5000;

interface Kept {
  readonly until: number;
  readonly answer: Promise<unknown>;
}

/** Only what every visitor sees the same: never a charged price or a permission. */
@Injectable()
export class CatalogCache {
  private readonly kept = new Map<string, Kept>();

  constructor(private readonly db: Db) {}

  /** The key has to name the language. */
  read<Answer>(key: string, work: () => Promise<Answer>): Promise<Answer> {
    const found = this.kept.get(key);
    if (found && found.until > Date.now()) return found.answer as Promise<Answer>;
    const entry = { until: Date.now() + KEPT_FOR_MS, answer: work() };
    this.kept.delete(key);
    this.kept.set(key, entry);
    entry.answer.catch(() => {
      if (this.kept.get(key) === entry) this.kept.delete(key);
    });
    if (this.kept.size > MOST_ENTRIES) this.kept.delete(this.kept.keys().next().value ?? '');
    return entry.answer;
  }

  async change<Result>(work: () => Promise<Result>): Promise<Result> {
    const result = await this.db.transaction(work);
    this.kept.clear();
    return result;
  }
}

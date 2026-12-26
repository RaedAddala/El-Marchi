import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import type { TransactionalAdapterDrizzleOrm } from '@nestjs-cls/transactional-adapter-drizzle-orm';
import type { Database } from './database.js';

export type DbAdapter = TransactionalAdapterDrizzleOrm<Database>;

/**
 * How feature code reaches the database.
 *
 * Queries always go through `tx`. Inside `transaction()` it is that
 * transaction, everywhere else the connection pool, so a query function never
 * needs to be told which one it is running on.
 */
@Injectable()
export class Db {
  constructor(private readonly host: TransactionHost<DbAdapter>) {}

  /** The transaction of the current call chain, or the pool when there is none. */
  get tx(): Database {
    return this.host.tx;
  }

  /**
   * Runs `work` in one transaction: it commits when `work` resolves and rolls
   * back when it throws. A call made inside another joins the outer transaction.
   */
  transaction<Result>(work: () => Promise<Result>): Promise<Result> {
    return this.host.withTransaction(work);
  }
}

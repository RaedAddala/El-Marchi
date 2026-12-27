import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import type { TransactionalAdapterDrizzleOrm } from '@nestjs-cls/transactional-adapter-drizzle-orm';
import type { Database } from './database.js';

@Injectable()
export class Db {
  constructor(private readonly host: TransactionHost<TransactionalAdapterDrizzleOrm<Database>>) {}

  get tx(): Database {
    return this.host.tx;
  }

  /** Commits when `work` resolves, rolls back when it throws. Inside another it joins that one. */
  transaction<Result>(work: () => Promise<Result>): Promise<Result> {
    return this.host.withTransaction(work);
  }
}

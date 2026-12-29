import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import { PinoLogger } from 'nestjs-pino';
import { AsyncLocalStorage } from 'node:async_hooks';
import pg from 'pg';
import { InjectConfig, type Config } from '../config/config.js';
import type { Database } from './database.js';

const current = new AsyncLocalStorage<Database>();

@Injectable()
export class Db implements OnApplicationShutdown {
  private readonly pool: pg.Pool;
  private readonly database: Database;

  constructor(@InjectConfig() config: Config, logger: PinoLogger) {
    logger.setContext('Database');
    this.pool = new pg.Pool({
      connectionString: config.databaseUrl,
      application_name: 'el-marchi-api',
      connectionTimeoutMillis: 5000,
      keepAlive: true,
      statement_timeout: 5000,
      idle_in_transaction_session_timeout: 10_000,
    });
    // Unhandled, a lost idle connection would end the process.
    this.pool.on('error', (error) => {
      logger.warn({ reason: error.message }, 'Idle connection lost');
    });
    this.database = drizzle({ client: this.pool });
  }

  get tx(): Database {
    return current.getStore() ?? this.database;
  }

  /** Joins a transaction that is already open. */
  transaction<Result>(work: () => Promise<Result>): Promise<Result> {
    if (current.getStore()) return work();
    return this.database.transaction((tx) => current.run(tx as unknown as Database, work));
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}

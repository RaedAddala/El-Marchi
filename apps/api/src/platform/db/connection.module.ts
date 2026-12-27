import { Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import { PinoLogger } from 'nestjs-pino';
import pg from 'pg';
import { CONFIG, type Config } from '../config/config.js';
import { DATABASE } from './database.js';

const POOL = Symbol('POOL');

@Module({
  providers: [
    {
      provide: POOL,
      inject: [CONFIG, PinoLogger],
      useFactory: (config: Config, logger: PinoLogger): pg.Pool => {
        logger.setContext('Database');
        const pool = new pg.Pool({
          connectionString: config.databaseUrl,
          application_name: 'el-marchi-api',
          connectionTimeoutMillis: 5000,
          keepAlive: true,
          // A query without an end would hold its connection, and there are ten. Migrations, the
          // seed and the job queue have connections of their own.
          statement_timeout: 5000,
          idle_in_transaction_session_timeout: 10_000,
        });
        // An idle connection that breaks must not take the process down; the pool replaces it.
        pool.on('error', (error) => {
          logger.warn({ reason: error.message }, 'Idle connection lost');
        });
        return pool;
      },
    },
    {
      provide: DATABASE,
      inject: [POOL],
      useFactory: (pool: pg.Pool) => drizzle({ client: pool }),
    },
  ],
  exports: [DATABASE],
})
export class ConnectionModule implements OnApplicationShutdown {
  constructor(@Inject(POOL) private readonly pool: pg.Pool) {}

  /** Runs after the HTTP server has stopped, so no request is still using a connection. */
  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}

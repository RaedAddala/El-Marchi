import { Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import { PinoLogger } from 'nestjs-pino';
import pg from 'pg';
import { CONFIG, type Config } from '../config/config.js';
import { DATABASE } from './database.js';

const POOL = Symbol('POOL');

/** Owns the connection pool: opens it lazily and closes it when the application stops. */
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
          // Fail a request quickly when the database is unreachable instead of queueing it.
          connectionTimeoutMillis: 5000,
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

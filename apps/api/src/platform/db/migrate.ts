import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

/** `apps/api/drizzle`, three folders up from this file in `src/` and in `dist/` alike. */
const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../../drizzle', import.meta.url));

/** Any fixed number: it names the lock that keeps two migration runs apart. */
const MIGRATION_LOCK = 4_150_701;

/**
 * Applies every migration the database has not run yet, in order. Safe to
 * start twice at once: the second run waits for the first and finds nothing to do.
 */
export async function runMigrations(databaseUrl: string): Promise<void> {
  const client = new pg.Client({
    connectionString: databaseUrl,
    application_name: 'el-marchi-migrate',
    // Give up on a server that does not answer, instead of waiting for the network to say so.
    connectionTimeoutMillis: 10_000,
  });
  await client.connect();
  try {
    const db = drizzle({ client });
    // Held by this connection and released when it closes.
    await db.execute(sql`select pg_advisory_lock(${MIGRATION_LOCK})`);
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  } finally {
    await client.end();
  }
}

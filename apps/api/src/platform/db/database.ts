import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

/**
 * The Drizzle client. Queries are written with the SQL builder
 * (`select().from(table)`), which needs no schema registered on the client, so
 * each module's tables stay in that module.
 */
export type Database = NodePgDatabase;

/** Injection token of the pooled {@link Database}. Feature code injects `Db` instead. */
export const DATABASE = Symbol('DATABASE');

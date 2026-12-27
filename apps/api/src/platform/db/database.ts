import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

export type Database = NodePgDatabase;

/** Fields to `set`. Drizzle leaves out the undefined ones. */
export type Changes<Row> = { [Field in keyof Row]?: Row[Field] | undefined };

/** Feature code injects `Db` instead. */
export const DATABASE = Symbol('DATABASE');

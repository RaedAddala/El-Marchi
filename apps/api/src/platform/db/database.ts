import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

export type Database = NodePgDatabase;

export type Changes<Row> = { [Field in keyof Row]?: Row[Field] | undefined };

export function stored<Row>([row]: readonly Row[]): Row {
  if (row === undefined) throw new Error('The database gave back no row');
  return row;
}

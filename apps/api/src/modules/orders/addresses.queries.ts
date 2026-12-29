import type { Created, PageQuery } from '@el-marchi/contracts';
import { and, desc, eq, getColumns } from 'drizzle-orm';
import { only, type Fields } from '../../platform/db/columns.js';
import { stored, type Changes, type Database } from '../../platform/db/database.js';
import { pageOf } from '../../platform/db/listing.js';
import { addresses } from './orders.schema.js';

const { userId: _userId, ...shown } = getColumns(addresses);

const isOwn = (userId: string, id: string) =>
  and(eq(addresses.id, id), eq(addresses.userId, userId));

export async function selectAddresses(tx: Database, userId: string, query: PageQuery) {
  const own = eq(addresses.userId, userId);
  const newest = tx.select(shown).from(addresses).where(own).orderBy(desc(addresses.id));
  return pageOf(query, newest, tx.$count(addresses, own));
}

export const countAddresses = (tx: Database, userId: string) =>
  tx.$count(addresses, eq(addresses.userId, userId));

export async function findAddress<Named extends Fields<typeof shown>>(
  tx: Database,
  userId: string,
  id: string,
  ...names: Named
) {
  const [row] = await tx.select(only(shown, names)).from(addresses).where(isOwn(userId, id));
  return row;
}

export async function insertAddress(
  tx: Database,
  address: typeof addresses.$inferInsert,
): Promise<Created> {
  return stored(await tx.insert(addresses).values(address).returning({ id: addresses.id }));
}

export async function updateAddress(
  tx: Database,
  userId: string,
  id: string,
  change: Changes<typeof addresses.$inferInsert>,
): Promise<boolean> {
  const { rowCount } = await tx
    .update(addresses)
    .set({ userId, ...change })
    .where(isOwn(userId, id));
  return rowCount === 1;
}

export async function deleteAddress(tx: Database, userId: string, id: string): Promise<boolean> {
  const { rowCount } = await tx.delete(addresses).where(isOwn(userId, id));
  return rowCount === 1;
}

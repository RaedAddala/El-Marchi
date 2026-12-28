import type { PageQuery } from '@el-marchi/contracts';
import { and, desc, eq } from 'drizzle-orm';
import type { Changes, Database } from '../../platform/db/database.js';
import { pageWindow } from '../../platform/db/listing.js';
import { addresses } from './orders.schema.js';

export type AddressRow = typeof addresses.$inferSelect;

const isOwn = (userId: string, id: string) =>
  and(eq(addresses.id, id), eq(addresses.userId, userId));

export async function selectAddresses(tx: Database, userId: string, query: PageQuery) {
  const { limit, offset } = pageWindow(query);
  const own = eq(addresses.userId, userId);
  const [rows, total] = await Promise.all([
    tx.select().from(addresses).where(own).orderBy(desc(addresses.id)).limit(limit).offset(offset),
    tx.$count(addresses, own),
  ]);
  return { rows, total };
}

export async function findAddress(
  tx: Database,
  userId: string,
  id: string,
): Promise<AddressRow | undefined> {
  const [row] = await tx.select().from(addresses).where(isOwn(userId, id));
  return row;
}

export async function insertAddress(
  tx: Database,
  address: typeof addresses.$inferInsert,
): Promise<AddressRow> {
  const [row] = await tx.insert(addresses).values(address).returning();
  if (!row) throw new Error('The address was not stored');
  return row;
}

export async function updateAddress(
  tx: Database,
  userId: string,
  id: string,
  change: Changes<typeof addresses.$inferInsert>,
): Promise<AddressRow | undefined> {
  const [row] = await tx
    .update(addresses)
    .set({ ...change, updatedAt: new Date() })
    .where(isOwn(userId, id))
    .returning();
  return row;
}

export async function deleteAddress(tx: Database, userId: string, id: string): Promise<boolean> {
  const { rowCount } = await tx.delete(addresses).where(isOwn(userId, id));
  return rowCount === 1;
}

import type { ListManagedSellersQuery, PageQuery, SellerStatus } from '@el-marchi/contracts';
import { and, asc, count, eq } from 'drizzle-orm';
import type { Changes, Database } from '../../platform/db/database.js';
import { containsText, pageWindow, sortOrder } from '../../platform/db/listing.js';
import { products, sellers } from './catalog.schema.js';
import { isOnSale } from './products.queries.js';

export type SellerRow = typeof sellers.$inferSelect;

export async function selectShops(tx: Database, query: PageQuery) {
  const { limit, offset } = pageWindow(query);
  const shops = tx
    .select({ slug: sellers.slug, name: sellers.name, products: count() })
    .from(sellers)
    .innerJoin(products, eq(products.sellerId, sellers.id))
    .where(isOnSale)
    .groupBy(sellers.id);
  const [rows, total] = await Promise.all([
    shops.orderBy(asc(sellers.name), asc(sellers.id)).limit(limit).offset(offset),
    tx.$count(
      tx
        .selectDistinct({ id: sellers.id })
        .from(sellers)
        .innerJoin(products, eq(products.sellerId, sellers.id))
        .where(isOnSale)
        .as('shops'),
    ),
  ]);
  return { rows, total };
}

export async function selectManagedSellers(tx: Database, query: ListManagedSellersQuery) {
  const wanted = and(
    containsText(query.q, [sellers.name, sellers.slug]),
    query.status === undefined ? undefined : eq(sellers.status, query.status),
  );
  const { limit, offset } = pageWindow(query);
  const columns = { name: sellers.name, created_at: sellers.createdAt };
  const [rows, total] = await Promise.all([
    tx
      .select()
      .from(sellers)
      .where(wanted)
      .orderBy(...sortOrder(query, columns, sellers.id))
      .limit(limit)
      .offset(offset),
    tx.$count(sellers, wanted),
  ]);
  return { rows, total };
}

export async function findSeller(tx: Database, id: string): Promise<SellerRow | undefined> {
  const [row] = await tx.select().from(sellers).where(eq(sellers.id, id));
  return row;
}

export async function findSellerOf(tx: Database, ownerId: string): Promise<SellerRow | undefined> {
  const [row] = await tx.select().from(sellers).where(eq(sellers.ownerId, ownerId));
  return row;
}

export async function insertSeller(
  tx: Database,
  seller: typeof sellers.$inferInsert,
): Promise<SellerRow | undefined> {
  const [created] = await tx
    .insert(sellers)
    .values(seller)
    .onConflictDoNothing({ target: sellers.slug })
    .returning();
  return created;
}

export async function updateSeller(
  tx: Database,
  id: string,
  change: Changes<typeof sellers.$inferInsert>,
): Promise<SellerRow | undefined> {
  const [changed] = await tx
    .update(sellers)
    .set({ ...change, updatedAt: new Date() })
    .where(eq(sellers.id, id))
    .returning();
  return changed;
}

export async function moveSeller(
  tx: Database,
  id: string,
  from: SellerStatus,
  to: SellerStatus,
): Promise<SellerRow | undefined> {
  const [moved] = await tx
    .update(sellers)
    .set({ status: to, updatedAt: new Date() })
    .where(and(eq(sellers.id, id), eq(sellers.status, from)))
    .returning();
  return moved;
}

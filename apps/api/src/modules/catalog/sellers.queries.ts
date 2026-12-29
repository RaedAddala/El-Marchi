import type {
  Created,
  ListManagedSellersQuery,
  PageQuery,
  SellerStatus,
} from '@el-marchi/contracts';
import { and, asc, count, eq, getColumns } from 'drizzle-orm';
import { only, type Fields } from '../../platform/db/columns.js';
import type { Changes, Database } from '../../platform/db/database.js';
import { containsText, pageOf } from '../../platform/db/listing.js';
import { products, sellers } from './catalog.schema.js';
import { isOnSale } from './products.queries.js';

const shop = getColumns(sellers);

type SellerRow = typeof sellers.$inferSelect;

export async function selectShops(tx: Database, query: PageQuery) {
  const shops = tx
    .select({ slug: sellers.slug, name: sellers.name, products: count() })
    .from(sellers)
    .innerJoin(products, eq(products.sellerId, sellers.id))
    .where(isOnSale)
    .groupBy(sellers.id);
  const byName = shops.orderBy(asc(sellers.name), asc(sellers.id));
  return pageOf(query, byName, tx.$count(shops.as('shops')));
}

export async function selectManagedSellers(tx: Database, query: ListManagedSellersQuery) {
  const wanted = and(
    containsText(query.q, [sellers.name, sellers.slug]),
    query.status === undefined ? undefined : eq(sellers.status, query.status),
  );
  const byName = tx
    .select(only(shop, ['id', 'ownerId', 'name', 'status']))
    .from(sellers)
    .where(wanted)
    .orderBy(asc(sellers.name), asc(sellers.id));
  return pageOf(query, byName, tx.$count(sellers, wanted));
}

export async function findSeller<Named extends Fields<typeof shop>>(
  tx: Database,
  id: string,
  ...names: Named
) {
  const [row] = await tx.select(only(shop, names)).from(sellers).where(eq(sellers.id, id));
  return row;
}

export async function findSellerIdOf(tx: Database, ownerId: string): Promise<string | undefined> {
  const [row] = await tx
    .select({ id: sellers.id })
    .from(sellers)
    .where(eq(sellers.ownerId, ownerId));
  return row?.id;
}

export async function insertSeller(
  tx: Database,
  seller: typeof sellers.$inferInsert,
): Promise<Created | undefined> {
  const [created] = await tx
    .insert(sellers)
    .values(seller)
    .onConflictDoNothing({ target: sellers.slug })
    .returning({ id: sellers.id });
  return created;
}

export async function updateSeller(
  tx: Database,
  id: string,
  change: Changes<typeof sellers.$inferInsert>,
): Promise<SellerRow | undefined> {
  const [changed] = await tx
    .update(sellers)
    // The id, because Drizzle refuses an empty `set`.
    .set({ ...change, id })
    .where(eq(sellers.id, id))
    .returning(shop);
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
    .set({ status: to })
    .where(and(eq(sellers.id, id), eq(sellers.status, from)))
    .returning(shop);
  return moved;
}

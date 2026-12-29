import { and, asc, eq, gt, inArray, isNull, lt, sql } from 'drizzle-orm';
import { only, type Fields } from '../../platform/db/columns.js';
import type { Database } from '../../platform/db/database.js';
import { cartLines, carts } from './cart.schema.js';

export type CartOwner = { readonly userId: string } | { readonly tokenHash: string };

export type CartLineRow = Pick<
  typeof cartLines.$inferSelect,
  'productId' | 'quantity' | 'seenPriceMinor'
>;

const isOf = (owner: CartOwner) =>
  'userId' in owner
    ? eq(carts.userId, owner.userId)
    : and(eq(carts.tokenHash, owner.tokenHash), gt(carts.expiresAt, new Date()));

const line = {
  productId: cartLines.productId,
  quantity: cartLines.quantity,
  seenPriceMinor: cartLines.seenPriceMinor,
};

export async function selectLinesOf<Named extends Fields<typeof line>>(
  tx: Database,
  owner: CartOwner,
  ...names: Named
) {
  return tx
    .select(only(line, names))
    .from(cartLines)
    .innerJoin(carts, eq(carts.id, cartLines.cartId))
    .where(isOf(owner))
    .orderBy(asc(cartLines.createdAt), asc(cartLines.productId));
}

export async function holdCart(
  tx: Database,
  owner: CartOwner,
  expiresAt: Date | null,
): Promise<string | undefined> {
  const [held] = await tx
    .update(carts)
    .set({ expiresAt })
    .where(isOf(owner))
    .returning({ id: carts.id });
  return held?.id;
}

export async function insertCart(
  tx: Database,
  owner: CartOwner,
  expiresAt: Date | null,
): Promise<string> {
  const [created] = await tx
    .insert(carts)
    .values({ ...owner, expiresAt })
    .onConflictDoUpdate({ target: carts.userId, set: { expiresAt } })
    .returning({ id: carts.id });
  if (!created) throw new Error('The cart was not stored');
  return created.id;
}

export async function deleteCart(tx: Database, id: string): Promise<void> {
  await tx.delete(carts).where(eq(carts.id, id));
}

export async function putLines(
  tx: Database,
  cartId: string,
  lines: readonly CartLineRow[],
): Promise<void> {
  if (lines.length === 0) return;
  await tx
    .insert(cartLines)
    .values(lines.map((row) => ({ cartId, ...row })))
    .onConflictDoUpdate({
      target: [cartLines.cartId, cartLines.productId],
      set: {
        quantity: sql`excluded.quantity`,
        seenPriceMinor: sql`excluded.seen_price_minor`,
      },
    });
}

export async function deleteLines(
  tx: Database,
  owner: CartOwner,
  productId?: string,
): Promise<void> {
  const own = tx.select({ id: carts.id }).from(carts).where(isOf(owner));
  await tx
    .delete(cartLines)
    .where(
      and(
        inArray(cartLines.cartId, own),
        productId === undefined ? undefined : eq(cartLines.productId, productId),
      ),
    );
}

export async function deleteExpiredCarts(tx: Database, now: Date): Promise<void> {
  await tx.delete(carts).where(and(isNull(carts.userId), lt(carts.expiresAt, now)));
}

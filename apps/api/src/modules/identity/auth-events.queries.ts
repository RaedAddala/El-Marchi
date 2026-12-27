import type { ListAuthEventsQuery } from '@el-marchi/contracts';
import { and, count, eq, inArray, sql } from 'drizzle-orm';
import type { Database } from '../../platform/db/database.js';
import { pageWindow, sortOrder } from '../../platform/db/listing.js';
import { authEvents, users } from './identity.schema.js';

export type AuthEventRow = typeof authEvents.$inferSelect;

export async function insertAuthEvent(
  tx: Database,
  event: typeof authEvents.$inferInsert,
): Promise<void> {
  await tx.insert(authEvents).values(event);
}

export async function selectAuthEvents(
  tx: Database,
  query: ListAuthEventsQuery,
): Promise<{ rows: AuthEventRow[]; total: number }> {
  const wanted = and(
    query.userId === undefined ? undefined : eq(authEvents.userId, query.userId),
    query.type === undefined ? undefined : eq(authEvents.type, query.type),
  );
  const { limit, offset } = pageWindow(query);
  const rows = await tx
    .select()
    .from(authEvents)
    .where(wanted)
    .orderBy(...sortOrder(query, { created_at: authEvents.createdAt }, authEvents.id))
    .limit(limit)
    .offset(offset);
  const [counted] = await tx.select({ total: count() }).from(authEvents).where(wanted);
  return { rows, total: counted?.total ?? 0 };
}

export async function hasSignedInFrom(
  tx: Database,
  email: string,
  address: string,
): Promise<boolean> {
  const [found] = await tx
    .select({ id: authEvents.id })
    .from(authEvents)
    .innerJoin(users, eq(users.id, authEvents.userId))
    .where(
      and(eq(users.email, email), eq(authEvents.type, 'signed_in'), eq(authEvents.ip, address)),
    )
    .limit(1);
  return found !== undefined;
}

/** The first sign-in of all is no news to them. */
export async function isNewAddress(
  tx: Database,
  userId: string,
  address: string | null,
): Promise<boolean> {
  const [seen] = await tx
    .select({
      before: count(),
      here: sql<number>`count(*) filter (where ${authEvents.ip} is not distinct from ${address})::int`,
    })
    .from(authEvents)
    .where(
      and(eq(authEvents.userId, userId), inArray(authEvents.type, ['signed_up', 'signed_in'])),
    );
  return seen !== undefined && seen.before > 0 && seen.here === 0;
}

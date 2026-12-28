import type { ListAuthEventsQuery } from '@el-marchi/contracts';
import { and, count, eq, getColumns, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Database } from '../../../platform/db/database.js';
import { pageWindow, sortOrder } from '../../../platform/db/listing.js';
import { authEvents, users } from '../identity.schema.js';

const actors = alias(users, 'actors');
const { id, type, ip, userAgent, createdAt } = getColumns(authEvents);

export async function insertAuthEvent(
  tx: Database,
  event: typeof authEvents.$inferInsert,
): Promise<void> {
  await tx.insert(authEvents).values(event);
}

export async function selectAuthEvents(tx: Database, query: ListAuthEventsQuery) {
  const wanted = and(
    query.userId === undefined ? undefined : eq(authEvents.userId, query.userId),
    query.type === undefined ? undefined : eq(authEvents.type, query.type),
  );
  const { limit, offset } = pageWindow(query);
  const [rows, [counted]] = await Promise.all([
    tx
      .select({
        ...{ id, type, ip, userAgent, createdAt },
        user: { id: users.id, name: users.name, email: users.email },
        actor: { id: actors.id, name: actors.name, email: actors.email },
      })
      .from(authEvents)
      .leftJoin(users, eq(users.id, authEvents.userId))
      .leftJoin(actors, eq(actors.id, authEvents.actorId))
      .where(wanted)
      .orderBy(...sortOrder(query, { created_at: authEvents.createdAt }, authEvents.id))
      .limit(limit)
      .offset(offset),
    tx.select({ total: count() }).from(authEvents).where(wanted),
  ]);
  return { rows, total: counted?.total ?? 0 };
}

/** What happened stays for as long as it is of use, without a trace of who it was. */
export async function blankEventsOf(tx: Database, userId: string): Promise<void> {
  await tx
    .update(authEvents)
    .set({ ip: null, userAgent: null })
    .where(or(eq(authEvents.userId, userId), eq(authEvents.actorId, userId)));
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

export async function deleteOldEvents(
  tx: Database,
  ofAccounts: Date,
  ofNobody: Date,
): Promise<void> {
  await tx
    .delete(authEvents)
    .where(
      or(
        lt(authEvents.createdAt, ofAccounts),
        and(isNull(authEvents.userId), lt(authEvents.createdAt, ofNobody)),
      ),
    );
}

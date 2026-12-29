import type { ListAuthEventsQuery, PageQuery } from '@el-marchi/contracts';
import { and, count, desc, eq, getColumns, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { only } from '../../../platform/db/columns.js';
import type { Database } from '../../../platform/db/database.js';
import { pageOf } from '../../../platform/db/listing.js';
import { authEvents, users } from '../identity.schema.js';

const actors = alias(users, 'actors');
const activity = only(getColumns(authEvents), ['id', 'type', 'ip', 'userAgent', 'createdAt']);
const newestFirst = [desc(authEvents.createdAt), desc(authEvents.id)];

export async function insertAuthEvent(
  tx: Database,
  event: typeof authEvents.$inferInsert,
): Promise<void> {
  await tx.insert(authEvents).values(event);
}

export async function selectActivityOf(tx: Database, userId: string, query: PageQuery) {
  const own = eq(authEvents.userId, userId);
  const newest = tx
    .select(activity)
    .from(authEvents)
    .where(own)
    .orderBy(...newestFirst);
  return pageOf(query, newest, tx.$count(authEvents, own));
}

export async function selectAuthEvents(tx: Database, query: ListAuthEventsQuery) {
  const wanted = and(
    query.userId === undefined ? undefined : eq(authEvents.userId, query.userId),
    query.type === undefined ? undefined : eq(authEvents.type, query.type),
  );
  const newest = tx
    .select({
      ...activity,
      user: { id: users.id, email: users.email },
      actor: { id: actors.id, email: actors.email },
    })
    .from(authEvents)
    .leftJoin(users, eq(users.id, authEvents.userId))
    .leftJoin(actors, eq(actors.id, authEvents.actorId))
    .where(wanted)
    .orderBy(...newestFirst);
  return pageOf(query, newest, tx.$count(authEvents, wanted));
}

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

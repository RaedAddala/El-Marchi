import type { PageQuery, Role } from '@el-marchi/contracts';
import { and, desc, eq, getColumns, lt, ne, or, sql, type SQL } from 'drizzle-orm';
import type { Database } from '../../../platform/db/database.js';
import { only, type Fields } from '../../../platform/db/columns.js';
import { pageOf } from '../../../platform/db/listing.js';
import { sessions, userRoles, users } from '../identity.schema.js';

const columns = getColumns(sessions);

export async function findPresentedSession(tx: Database, tokenHash: string) {
  const [found] = await tx
    .select({
      session: only(columns, [
        'id',
        'userId',
        'rotatedAt',
        'receivedAt',
        'reauthAt',
        'lastSeenAt',
        'idleExpiresAt',
        'absoluteExpiresAt',
      ]),
      renewalSalt: sql<
        string | null
      >`case when ${sessions.tokenHash} <> ${tokenHash} then ${sessions.renewalSalt} end`,
      isCurrentToken: sql<boolean>`${sessions.tokenHash} = ${tokenHash}`,
      status: users.status,
      emailVerifiedAt: users.emailVerifiedAt,
      roles: sql<
        Role[]
      >`array(select ${userRoles.role} from ${userRoles} where ${userRoles.userId} = ${users.id})`,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(or(eq(sessions.tokenHash, tokenHash), eq(sessions.previousTokenHash, tokenHash)));
  return found;
}

export type PresentedSession = NonNullable<Awaited<ReturnType<typeof findPresentedSession>>>;

export async function insertSession(
  tx: Database,
  session: typeof sessions.$inferInsert,
): Promise<void> {
  await tx.insert(sessions).values(session);
}

export async function updateSessionInUse(
  tx: Database,
  tokenHash: string,
  change: Partial<typeof sessions.$inferInsert>,
): Promise<boolean> {
  const changed = await tx
    .update(sessions)
    .set(change)
    .where(eq(sessions.tokenHash, tokenHash))
    .returning({ id: sessions.id });
  return changed.length > 0;
}

export async function updateReauthAt(tx: Database, id: string, at: Date): Promise<void> {
  await tx.update(sessions).set({ reauthAt: at }).where(eq(sessions.id, id));
}

export async function shortenSessions(
  tx: Database,
  userId: string,
  limits: { idleExpiresAt: Date; absoluteExpiresAt: Date },
): Promise<void> {
  const sooner = (column: SQL, limit: Date) =>
    sql`least(${column}, ${limit.toISOString()}::timestamptz)`;
  await tx
    .update(sessions)
    .set({
      idleExpiresAt: sooner(sql`${sessions.idleExpiresAt}`, limits.idleExpiresAt),
      absoluteExpiresAt: sooner(sql`${sessions.absoluteExpiresAt}`, limits.absoluteExpiresAt),
    })
    .where(eq(sessions.userId, userId));
}

export async function deleteSession(tx: Database, id: string): Promise<boolean> {
  const deleted = await tx
    .delete(sessions)
    .where(eq(sessions.id, id))
    .returning({ id: sessions.id });
  return deleted.length > 0;
}

export async function deleteSessionOf(tx: Database, userId: string, id: string): Promise<boolean> {
  const deleted = await tx
    .delete(sessions)
    .where(and(eq(sessions.id, id), eq(sessions.userId, userId)))
    .returning({ id: sessions.id });
  return deleted.length > 0;
}

export async function deleteSessionByToken(tx: Database, tokenHash: string): Promise<void> {
  await tx
    .delete(sessions)
    .where(or(eq(sessions.tokenHash, tokenHash), eq(sessions.previousTokenHash, tokenHash)));
}

export async function deleteSessionsOf(
  tx: Database,
  userId: string,
  keepId?: string,
): Promise<void> {
  await tx
    .delete(sessions)
    .where(
      and(eq(sessions.userId, userId), keepId === undefined ? undefined : ne(sessions.id, keepId)),
    );
}

export async function selectSessionsOf<Named extends Fields<typeof columns>>(
  tx: Database,
  userId: string,
  query: PageQuery,
  ...names: Named
) {
  const now = new Date().toISOString();
  const usable = and(
    eq(sessions.userId, userId),
    sql`${sessions.idleExpiresAt} > ${now}::timestamptz`,
    sql`${sessions.absoluteExpiresAt} > ${now}::timestamptz`,
  );
  const latest = tx
    .select(only(columns, names))
    .from(sessions)
    .where(usable)
    .orderBy(desc(sessions.lastSeenAt), desc(sessions.id));
  return pageOf(query, latest, tx.$count(sessions, usable));
}

export async function deleteExpiredSessions(tx: Database, now: Date): Promise<void> {
  await tx
    .delete(sessions)
    .where(or(lt(sessions.idleExpiresAt, now), lt(sessions.absoluteExpiresAt, now)));
}

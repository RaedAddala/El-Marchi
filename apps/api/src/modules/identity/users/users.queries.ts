import type { ListUsersQuery, Role } from '@el-marchi/contracts';
import { and, count, eq, exists, getColumns, gt, inArray, isNull, ne, sql } from 'drizzle-orm';
import type { Changes, Database } from '../../../platform/db/database.js';
import { databaseFailure, PG_ERROR } from '../../../platform/db/errors.js';
import { containsText, pageWindow, sortOrder } from '../../../platform/db/listing.js';
import { deleteEmailTokensOf } from '../auth/email-tokens.queries.js';
import { credentials, userRoles, users } from '../identity.schema.js';

type UserStatus = (typeof users.$inferSelect)['status'];

export type UserRow = typeof users.$inferSelect & { readonly roles: Role[] };

const person = {
  ...getColumns(users),
  roles: sql<
    Role[]
  >`array(select r.role from ${userRoles} r where r.user_id = users.id order by r.role)`,
};

const selectUsers = (tx: Database) => tx.select(person).from(users);

export async function findUser(tx: Database, id: string): Promise<UserRow | undefined> {
  const [row] = await selectUsers(tx).where(eq(users.id, id));
  return row;
}

export async function findUserByEmail(tx: Database, email: string): Promise<UserRow | undefined> {
  const [row] = await selectUsers(tx).where(eq(users.email, email));
  return row;
}

export async function selectUserPage(
  tx: Database,
  query: ListUsersQuery,
): Promise<{ rows: UserRow[]; total: number }> {
  const wanted = and(
    containsText(query.q, [users.email, users.name]),
    query.status === undefined ? undefined : eq(users.status, query.status),
    query.role === undefined
      ? undefined
      : exists(
          tx
            .select({ role: userRoles.role })
            .from(userRoles)
            .where(and(eq(userRoles.userId, users.id), eq(userRoles.role, query.role))),
        ),
  );
  const columns = { created_at: users.createdAt, email: users.email, name: users.name };
  const { limit, offset } = pageWindow(query);
  const [rows, [counted]] = await Promise.all([
    selectUsers(tx)
      .where(wanted)
      .orderBy(...sortOrder(query, columns, users.id))
      .limit(limit)
      .offset(offset),
    tx.select({ total: count() }).from(users).where(wanted),
  ]);
  return { rows, total: counted?.total ?? 0 };
}

export async function insertUser(
  tx: Database,
  user: { email: string; name: string; locale: string; passwordHash: string; roles: Role[] },
): Promise<string | undefined> {
  const { passwordHash, roles, ...person } = user;
  const [created] = await tx
    .insert(users)
    .values(person)
    .onConflictDoNothing({ target: users.email })
    .returning({ id: users.id });
  if (!created) return undefined;
  await tx.insert(credentials).values({ userId: created.id, passwordHash });
  await insertRoles(tx, created.id, roles);
  return created.id;
}

export async function updateUser(
  tx: Database,
  id: string,
  change: Changes<typeof users.$inferInsert>,
): Promise<UserRow | undefined> {
  const [row] = await tx
    .update(users)
    .set({ ...change, updatedAt: new Date() })
    .where(eq(users.id, id))
    .returning(person);
  return row;
}

/** With its sessions, tokens, codes, roles and cart. */
export async function deleteUser(tx: Database, id: string): Promise<void> {
  await tx.delete(users).where(eq(users.id, id));
}

export async function moveStatus(
  tx: Database,
  id: string,
  from: UserStatus,
  to: UserStatus,
): Promise<boolean> {
  const moved = await tx
    .update(users)
    .set({ status: to, updatedAt: new Date() })
    .where(and(eq(users.id, id), eq(users.status, from)))
    .returning({ id: users.id });
  return moved.length > 0;
}

async function insertRoles(tx: Database, userId: string, roles: readonly Role[]): Promise<void> {
  await tx.insert(userRoles).values(roles.map((role) => ({ userId, role })));
}

export async function replaceRoles(
  tx: Database,
  userId: string,
  roles: readonly Role[],
): Promise<void> {
  await tx.delete(userRoles).where(eq(userRoles.userId, userId));
  await insertRoles(tx, userId, roles);
}

/**
 * Two administrators who demote each other at the same moment would otherwise both see the
 * other still in office.
 */
export async function lockAdministrators(tx: Database): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('identity.administrators'))`);
}

export async function countOtherAdministrators(tx: Database, userId: string): Promise<number> {
  const [counted] = await tx
    .select({ total: count() })
    .from(userRoles)
    .innerJoin(users, eq(users.id, userRoles.userId))
    .where(and(eq(userRoles.role, 'admin'), eq(users.status, 'active'), ne(users.id, userId)));
  return counted?.total ?? 0;
}

export async function findCredentials(
  tx: Database,
  person: { readonly id: string } | { readonly email: string },
): Promise<
  { userId: string; email: string; status: UserStatus; passwordHash: string } | undefined
> {
  const [found] = await tx
    .select({
      userId: users.id,
      email: users.email,
      status: users.status,
      passwordHash: credentials.passwordHash,
    })
    .from(users)
    .innerJoin(credentials, eq(credentials.userId, users.id))
    .where('id' in person ? eq(users.id, person.id) : eq(users.email, person.email));
  return found;
}

export async function holdPasswordHash(
  tx: Database,
  userId: string,
  passwordHash: string,
): Promise<boolean> {
  const [held] = await tx
    .select({ userId: credentials.userId })
    .from(credentials)
    .where(and(eq(credentials.userId, userId), eq(credentials.passwordHash, passwordHash)))
    .for('update');
  return held !== undefined;
}

export async function renewPasswordHash(
  tx: Database,
  userId: string,
  passwordHash: string,
): Promise<void> {
  await tx.update(credentials).set({ passwordHash }).where(eq(credentials.userId, userId));
}

export async function replacePassword(
  tx: Database,
  userId: string,
  passwordHash: string,
): Promise<void> {
  await tx
    .update(credentials)
    .set({ passwordHash, updatedAt: new Date() })
    .where(eq(credentials.userId, userId));
  await deleteEmailTokensOf(tx, userId);
}

export async function passwordChangedSince(
  tx: Database,
  userId: string,
  moment: Date,
): Promise<boolean> {
  const [found] = await tx
    .select({ userId: credentials.userId })
    .from(credentials)
    .where(and(eq(credentials.userId, userId), gt(credentials.updatedAt, moment)));
  return found !== undefined;
}

export async function markEmailVerified(tx: Database, id: string): Promise<void> {
  const now = new Date();
  await tx
    .update(users)
    .set({ emailVerifiedAt: now, updatedAt: now })
    .where(and(eq(users.id, id), isNull(users.emailVerifiedAt)));
}

/** False when somebody has the address; the transaction is then lost. */
export async function changeUserEmail(tx: Database, id: string, email: string): Promise<boolean> {
  const now = new Date();
  try {
    await tx
      .update(users)
      .set({ email, emailVerifiedAt: now, updatedAt: now })
      .where(eq(users.id, id));
    return true;
  } catch (error) {
    if (databaseFailure(error)?.code === PG_ERROR.uniqueViolation) return false;
    throw error;
  }
}

export async function selectNames(tx: Database, ids: readonly string[]) {
  if (ids.length === 0) return [];
  return tx
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(inArray(users.id, [...ids]));
}

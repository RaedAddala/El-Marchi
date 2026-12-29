import type { ListUsersQuery, Role } from '@el-marchi/contracts';
import {
  and,
  count,
  desc,
  eq,
  exists,
  getColumns,
  gt,
  inArray,
  isNull,
  ne,
  sql,
} from 'drizzle-orm';
import type { Changes, Database } from '../../../platform/db/database.js';
import { only, type Fields } from '../../../platform/db/columns.js';
import { databaseFailure, PG_ERROR } from '../../../platform/db/errors.js';
import { containsText, pageOf } from '../../../platform/db/listing.js';
import { deleteEmailTokensOf } from '../auth/email-tokens.queries.js';
import { credentials, userRoles, users } from '../identity.schema.js';

type UserStatus = (typeof users.$inferSelect)['status'];

export type UserRow = typeof users.$inferSelect & { readonly roles: Role[] };

export const ACCOUNT = [
  'id',
  'email',
  'emailVerifiedAt',
  'name',
  'phone',
  'birthDate',
  'locale',
  'roles',
] as const satisfies readonly (keyof UserRow)[];

export type AccountRow = Pick<UserRow, (typeof ACCOUNT)[number]>;

const person = {
  ...getColumns(users),
  roles: sql<
    Role[]
  >`array(select r.role from ${userRoles} r where r.user_id = users.id order by r.role)`,
};

export type PersonFields = Fields<typeof person>;

export async function findUser<Named extends PersonFields>(
  tx: Database,
  id: string,
  ...names: Named
) {
  const [row] = await tx.select(only(person, names)).from(users).where(eq(users.id, id));
  return row;
}

export async function findUserByEmail<Named extends PersonFields>(
  tx: Database,
  email: string,
  ...names: Named
) {
  const [row] = await tx.select(only(person, names)).from(users).where(eq(users.email, email));
  return row;
}

export async function selectUserPage(tx: Database, query: ListUsersQuery) {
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
  const newest = tx
    .select(only(person, ['id', 'email', 'name', 'roles', 'status', 'createdAt']))
    .from(users)
    .where(wanted)
    .orderBy(desc(users.createdAt), desc(users.id));
  return pageOf(query, newest, tx.$count(users, wanted));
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
): Promise<void> {
  await tx
    .update(users)
    // The id, because Drizzle refuses an empty `set`.
    .set({ ...change, id })
    .where(eq(users.id, id));
}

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
    .set({ status: to })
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

/** Locks, or two administrators who demote each other would leave none. */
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

const credentialsOf = {
  userId: users.id,
  email: users.email,
  status: users.status,
  passwordHash: credentials.passwordHash,
};

export async function findCredentials<Named extends Fields<typeof credentialsOf>>(
  tx: Database,
  person: { readonly id: string } | { readonly email: string },
  ...names: Named
) {
  const [found] = await tx
    .select(only(credentialsOf, names))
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
  await tx
    .update(users)
    .set({ emailVerifiedAt: new Date() })
    .where(and(eq(users.id, id), isNull(users.emailVerifiedAt)));
}

export async function changeUserEmail(tx: Database, id: string, email: string): Promise<boolean> {
  try {
    await tx.update(users).set({ email, emailVerifiedAt: new Date() }).where(eq(users.id, id));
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

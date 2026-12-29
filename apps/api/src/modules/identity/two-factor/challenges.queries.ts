import type { TwoFactorMode } from '@el-marchi/contracts';
import { and, count, eq, getColumns, gt, isNotNull, lt, lte, sql } from 'drizzle-orm';
import { only, type Fields } from '../../../platform/db/columns.js';
import type { Database } from '../../../platform/db/database.js';
import { settings } from '../../../platform/settings/settings.schema.js';
import { twoFactorChallenges as challenges } from '../identity.schema.js';

const columns = getColumns(challenges);

const usable = (tokenHash: string) =>
  and(eq(challenges.tokenHash, tokenHash), gt(challenges.expiresAt, new Date()));

export async function insertChallenge(
  tx: Database,
  challenge: typeof challenges.$inferInsert,
): Promise<string> {
  const [created] = await tx.insert(challenges).values(challenge).returning({ id: challenges.id });
  if (!created) throw new Error('The challenge was not stored');
  return created.id;
}

export async function findChallenge<Named extends Fields<typeof columns>>(
  tx: Database,
  tokenHash: string,
  ...names: Named
) {
  const [found] = await tx.select(only(columns, names)).from(challenges).where(usable(tokenHash));
  return found;
}

export async function countChallenges(tx: Database, userId: string): Promise<number> {
  const [counted] = await tx
    .select({ total: count() })
    .from(challenges)
    .where(and(eq(challenges.userId, userId), gt(challenges.expiresAt, new Date())));
  return counted?.total ?? 0;
}

/** Counted before the code is compared, so that parallel tries all count. */
export async function countAttempt(tx: Database, tokenHash: string, most: number) {
  const [counted] = await tx
    .update(challenges)
    .set({ attempts: sql`${challenges.attempts} + 1` })
    .where(and(usable(tokenHash), lt(challenges.attempts, most)))
    .returning(only(columns, ['id', 'userId', 'codeHash', 'attempts']));
  return counted;
}

export async function countResend(
  tx: Database,
  id: string,
  limits: { readonly notSince: Date; readonly most: number },
): Promise<boolean> {
  const counted = await tx
    .update(challenges)
    .set({ codesSent: sql`${challenges.codesSent} + 1`, lastSentAt: new Date() })
    .where(
      and(
        eq(challenges.id, id),
        lte(challenges.lastSentAt, limits.notSince),
        lt(challenges.codesSent, limits.most),
      ),
    )
    .returning({ id: challenges.id });
  return counted.length > 0;
}

export async function setCode(
  tx: Database,
  id: string,
  codeHash: string,
): Promise<string | undefined> {
  const [found] = await tx
    .update(challenges)
    .set({ codeHash })
    .where(and(eq(challenges.id, id), gt(challenges.expiresAt, new Date())))
    .returning({ userId: challenges.userId });
  return found?.userId;
}

export async function takeChallenge(tx: Database, id: string): Promise<boolean> {
  const taken = await tx
    .delete(challenges)
    .where(and(eq(challenges.id, id), isNotNull(challenges.codeHash)))
    .returning({ id: challenges.id });
  return taken.length > 0;
}

export async function deleteChallenge(tx: Database, id: string): Promise<void> {
  await tx.delete(challenges).where(eq(challenges.id, id));
}

export async function deleteChallengesOf(tx: Database, userId: string): Promise<void> {
  await tx.delete(challenges).where(eq(challenges.userId, userId));
}

export async function deleteExpiredChallenges(tx: Database, now: Date): Promise<void> {
  await tx.delete(challenges).where(lt(challenges.expiresAt, now));
}

const TWO_FACTOR = 'security.two_factor';

export async function selectTwoFactorMode(tx: Database): Promise<unknown> {
  const [row] = await tx
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, TWO_FACTOR));
  return row?.value;
}

export async function saveTwoFactorMode(tx: Database, mode: TwoFactorMode): Promise<void> {
  await tx
    .insert(settings)
    .values({ key: TWO_FACTOR, value: mode })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value: mode },
    });
}

import { and, count, eq, gt, isNotNull, lt, lte, sql } from 'drizzle-orm';
import type { Database } from '../../../platform/db/database.js';
import { twoFactorChallenges as challenges } from '../identity.schema.js';

type ChallengeRow = typeof challenges.$inferSelect;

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

export async function findChallenge(
  tx: Database,
  tokenHash: string,
): Promise<ChallengeRow | undefined> {
  const [found] = await tx.select().from(challenges).where(usable(tokenHash));
  return found;
}

export async function countChallenges(tx: Database, userId: string): Promise<number> {
  const [counted] = await tx
    .select({ total: count() })
    .from(challenges)
    .where(and(eq(challenges.userId, userId), gt(challenges.expiresAt, new Date())));
  return counted?.total ?? 0;
}

/** Counted before the code is compared, so tries that arrive together are all counted. */
export async function countAttempt(
  tx: Database,
  tokenHash: string,
  most: number,
): Promise<ChallengeRow | undefined> {
  const [counted] = await tx
    .update(challenges)
    .set({ attempts: sql`${challenges.attempts} + 1` })
    .where(and(usable(tokenHash), lt(challenges.attempts, most)))
    .returning();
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

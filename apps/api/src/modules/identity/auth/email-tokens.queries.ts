import { and, count, eq, gt, lt } from 'drizzle-orm';
import type { Database } from '../../../platform/db/database.js';
import { emailTokens } from '../identity.schema.js';

export type EmailToken = typeof emailTokens.$inferSelect;
export type EmailTokenPurpose = EmailToken['purpose'];

export async function insertEmailToken(
  tx: Database,
  token: typeof emailTokens.$inferInsert,
): Promise<void> {
  await tx.insert(emailTokens).values(token);
}

const usable = (tokenHash: string) =>
  and(eq(emailTokens.tokenHash, tokenHash), gt(emailTokens.expiresAt, new Date()));

export async function findEmailToken(
  tx: Database,
  tokenHash: string,
): Promise<EmailToken | undefined> {
  const [found] = await tx.select().from(emailTokens).where(usable(tokenHash));
  return found;
}

export async function takeEmailToken(
  tx: Database,
  tokenHash: string,
): Promise<EmailToken | undefined> {
  const [taken] = await tx.delete(emailTokens).where(usable(tokenHash)).returning();
  return taken;
}

export async function countEmailTokens(
  tx: Database,
  userId: string,
  purpose: EmailTokenPurpose,
): Promise<number> {
  const [counted] = await tx
    .select({ total: count() })
    .from(emailTokens)
    .where(
      and(
        eq(emailTokens.userId, userId),
        eq(emailTokens.purpose, purpose),
        gt(emailTokens.expiresAt, new Date()),
      ),
    );
  return counted?.total ?? 0;
}

export async function deleteEmailTokensOf(
  tx: Database,
  userId: string,
  purpose?: EmailTokenPurpose,
): Promise<void> {
  await tx
    .delete(emailTokens)
    .where(
      and(
        eq(emailTokens.userId, userId),
        purpose === undefined ? undefined : eq(emailTokens.purpose, purpose),
      ),
    );
}

export async function deleteExpiredEmailTokens(tx: Database, now: Date): Promise<void> {
  await tx.delete(emailTokens).where(lt(emailTokens.expiresAt, now));
}

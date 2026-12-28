import type { ShippingZone } from '@el-marchi/contracts';
import { asc, eq, inArray, sql } from 'drizzle-orm';
import type { Database } from '../../platform/db/database.js';
import { shippingTerms } from './shipping.schema.js';

export type TermsRow = typeof shippingTerms.$inferSelect;

export async function findTerms(tx: Database, sellerId: string): Promise<TermsRow | undefined> {
  const [row] = await tx.select().from(shippingTerms).where(eq(shippingTerms.sellerId, sellerId));
  return row;
}

export async function putTerms(
  tx: Database,
  terms: Omit<typeof shippingTerms.$inferInsert, 'updatedAt'>,
): Promise<TermsRow> {
  const { sellerId, ...set } = terms;
  const [row] = await tx
    .insert(shippingTerms)
    .values(terms)
    .onConflictDoUpdate({
      target: shippingTerms.sellerId,
      set: { ...set, updatedAt: new Date() },
    })
    .returning();
  if (!row) throw new Error(`The terms of ${sellerId} were not stored`);
  return row;
}

/** The database compares the cities, as it does in a search: without case, accents or vowel signs. */
export async function selectRates(
  tx: Database,
  sellerIds: readonly string[],
  to: { readonly region: string | null; readonly city: string },
) {
  const isRegion = sql`${shippingTerms.region} is not distinct from ${to.region}`;
  const isCity = sql`search_text(${shippingTerms.city}) = search_text(${to.city})`;
  return tx
    .select({
      sellerId: shippingTerms.sellerId,
      zone: sql<ShippingZone>`case
        when ${isRegion} and ${isCity} then 'city'
        when ${isRegion} and ${shippingTerms.region} is not null then 'region'
        else 'country'
      end`,
      cityFee: shippingTerms.cityFeeMinor,
      regionFee: shippingTerms.regionFeeMinor,
      countryFee: shippingTerms.countryFeeMinor,
    })
    .from(shippingTerms)
    .where(inArray(shippingTerms.sellerId, [...sellerIds]));
}

export async function selectCities(tx: Database) {
  return tx
    .selectDistinct({ region: shippingTerms.region, name: shippingTerms.city })
    .from(shippingTerms)
    .orderBy(asc(shippingTerms.city));
}

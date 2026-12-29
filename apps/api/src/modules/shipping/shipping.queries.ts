import type { ShippingTerms, ShippingZone } from '@el-marchi/contracts';
import { asc, eq, inArray, sql } from 'drizzle-orm';
import { stored, type Database } from '../../platform/db/database.js';
import { shippingTerms } from './shipping.schema.js';

const terms = {
  region: shippingTerms.region,
  city: shippingTerms.city,
  cityFee: shippingTerms.cityFeeMinor,
  regionFee: shippingTerms.regionFeeMinor,
  countryFee: shippingTerms.countryFeeMinor,
};

export async function findTerms(
  tx: Database,
  sellerId: string,
): Promise<ShippingTerms | undefined> {
  const [row] = await tx
    .select(terms)
    .from(shippingTerms)
    .where(eq(shippingTerms.sellerId, sellerId));
  return row;
}

export async function putTerms(
  tx: Database,
  sellerId: string,
  { region, city, cityFee, regionFee, countryFee }: ShippingTerms,
): Promise<ShippingTerms> {
  const set = {
    region,
    city,
    cityFeeMinor: cityFee,
    regionFeeMinor: regionFee,
    countryFeeMinor: countryFee,
  };
  return stored(
    await tx
      .insert(shippingTerms)
      .values({ sellerId, ...set })
      .onConflictDoUpdate({ target: shippingTerms.sellerId, set })
      .returning(terms),
  );
}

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
      cityFee: terms.cityFee,
      regionFee: terms.regionFee,
      countryFee: terms.countryFee,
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

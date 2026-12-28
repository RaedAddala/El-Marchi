import {
  PROBLEM_CODES,
  type SetShippingTerms,
  type ShippingTerms,
  type ShippingZone,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import type { CurrentUser } from '../../platform/auth/current-user.js';
import { Db } from '../../platform/db/db.js';
import { ProblemException } from '../../platform/http/problem.js';
import { SellersService } from '../catalog/index.js';
import { PlacesService } from './places.service.js';
import { findTerms, putTerms, selectRates, type TermsRow } from './shipping.queries.js';

export interface Destination {
  readonly region: string | null;
  readonly city: string;
}

export interface Rate {
  readonly zone: ShippingZone;
  readonly feeMinor: number;
}

@Injectable()
export class ShippingService {
  constructor(
    private readonly db: Db,
    private readonly sellers: SellersService,
    private readonly places: PlacesService,
  ) {}

  async read(sellerId: string, worker: CurrentUser): Promise<ShippingTerms> {
    await this.sellers.requireManaged(sellerId, worker);
    const terms = await findTerms(this.db.tx, sellerId);
    if (!terms) throw new ProblemException(404, PROBLEM_CODES.notFound);
    return toTerms(terms);
  }

  async set(
    sellerId: string,
    terms: SetShippingTerms,
    worker: CurrentUser,
  ): Promise<ShippingTerms> {
    await this.sellers.requireManaged(sellerId, worker);
    this.places.requireRegion(terms.region);
    const { region, city, cityFee, regionFee, countryFee } = terms;
    return toTerms(
      await putTerms(this.db.tx, {
        sellerId,
        region,
        city,
        cityFeeMinor: cityFee,
        regionFeeMinor: regionFee,
        countryFeeMinor: countryFee,
      }),
    );
  }

  /** A shop that is missing in the answer does not send there. */
  async rates(
    sellerIds: readonly string[],
    destination: Destination,
  ): Promise<ReadonlyMap<string, Rate>> {
    if (sellerIds.length === 0) return new Map();
    const rows = await selectRates(this.db.tx, sellerIds, destination);
    return new Map(
      rows.flatMap(({ sellerId, zone, cityFee, regionFee, countryFee }) => {
        const feeMinor = { city: cityFee, region: regionFee, country: countryFee }[zone];
        return feeMinor === null ? [] : [[sellerId, { zone, feeMinor }] as const];
      }),
    );
  }
}

const toTerms = (row: TermsRow): ShippingTerms => ({
  region: row.region,
  city: row.city,
  cityFee: row.cityFeeMinor,
  regionFee: row.regionFeeMinor,
  countryFee: row.countryFeeMinor,
  updatedAt: row.updatedAt.toISOString(),
});

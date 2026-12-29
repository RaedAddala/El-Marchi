import type { ShippingTerms, ShippingZone } from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import type { CurrentUser } from '../../platform/auth/current-user.js';
import { Db } from '../../platform/db/db.js';
import { notFound } from '../../platform/http/problem.js';
import { SellersService } from '../catalog/index.js';
import { PlacesService } from './places.service.js';
import { findTerms, putTerms, selectRates } from './shipping.queries.js';

interface Destination {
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
    if (!terms) throw notFound();
    return terms;
  }

  async set(sellerId: string, terms: ShippingTerms, worker: CurrentUser): Promise<ShippingTerms> {
    await this.sellers.requireManaged(sellerId, worker);
    this.places.requireRegion(terms.region);
    return putTerms(this.db.tx, sellerId, terms);
  }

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

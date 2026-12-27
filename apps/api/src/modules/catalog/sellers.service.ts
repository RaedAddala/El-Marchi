import {
  CATALOG_PROBLEM_CODES,
  next,
  PROBLEM_CODES,
  SELLER_TRANSITIONS,
  type CreateSeller,
  type ListManagedSellersQuery,
  type Page,
  type PageQuery,
  type Seller,
  type SellerAction,
  type SellerSummary,
  type UpdateSeller,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import type { ClientInfo } from '../../platform/auth/client.js';
import type { CurrentUser } from '../../platform/auth/current-user.js';
import { Db } from '../../platform/db/db.js';
import { databaseFailure, PG_ERROR } from '../../platform/db/errors.js';
import { toPage } from '../../platform/db/listing.js';
import { ProblemException } from '../../platform/http/problem.js';
import { UsersService } from '../identity/index.js';
import { CatalogCache } from './catalog.cache.js';
import {
  findSeller,
  insertSeller,
  moveSeller,
  selectManagedSellers,
  selectShops,
  updateSeller,
  type SellerRow,
} from './sellers.queries.js';
import { slugsFor } from './slugs.js';

interface StaffAction {
  readonly actor: CurrentUser;
  readonly client: ClientInfo;
}

const notFound = (): ProblemException => new ProblemException(404, PROBLEM_CODES.notFound);
const refused = (code: string): ProblemException => new ProblemException(409, code);

@Injectable()
export class SellersService {
  constructor(
    private readonly db: Db,
    private readonly cache: CatalogCache,
    private readonly users: UsersService,
  ) {}

  async list(query: PageQuery): Promise<Page<SellerSummary>> {
    return this.cache.read(`sellers ${JSON.stringify(query)}`, async () => {
      const { rows, total } = await selectShops(this.db.tx, query);
      return toPage(rows, { total }, query);
    });
  }

  async listManaged(query: ListManagedSellersQuery): Promise<Page<Seller>> {
    const { rows, total } = await selectManagedSellers(this.db.tx, query);
    return toPage(rows.map(toSeller), { total }, query);
  }

  async create({ slug, ...shop }: CreateSeller, action: StaffAction): Promise<Seller> {
    return this.change(async () => {
      await this.makeSeller(shop.ownerId, action);
      for (const candidate of slug === undefined ? slugsFor(shop.name, 'shop') : [slug]) {
        // eslint-disable-next-line no-await-in-loop -- the next one is only tried when this one is taken
        const created = await insertSeller(this.db.tx, { ...shop, slug: candidate });
        if (created) return toSeller(created);
      }
      throw refused(CATALOG_PROBLEM_CODES.slugTaken);
    });
  }

  async update(id: string, change: UpdateSeller, action: StaffAction): Promise<Seller> {
    return this.change(async () => {
      if (change.ownerId !== undefined) await this.makeSeller(change.ownerId, action);
      const changed = await updateSeller(this.db.tx, id, change);
      if (!changed) throw notFound();
      return toSeller(changed);
    });
  }

  async act(id: string, action: SellerAction): Promise<Seller> {
    return this.change(async () => {
      const seller = await findSeller(this.db.tx, id);
      if (!seller) throw notFound();
      const to = next(SELLER_TRANSITIONS, seller.status, action);
      const moved = to && (await moveSeller(this.db.tx, id, seller.status, to));
      if (!moved) throw refused(CATALOG_PROBLEM_CODES.invalidTransition);
      return toSeller(moved);
    });
  }

  private async makeSeller(ownerId: string, action: StaffAction): Promise<void> {
    if (await this.users.giveRole(ownerId, 'seller', action)) return;
    throw refused(CATALOG_PROBLEM_CODES.unknownOwner);
  }

  private async change(work: () => Promise<Seller>): Promise<Seller> {
    try {
      return await this.cache.change(work);
    } catch (error) {
      const failure = databaseFailure(error);
      if (failure?.code !== PG_ERROR.uniqueViolation) throw error;
      const isOwner = failure.constraint?.includes('owner') ?? false;
      throw refused(
        isOwner ? CATALOG_PROBLEM_CODES.ownsAnotherShop : CATALOG_PROBLEM_CODES.slugTaken,
      );
    }
  }
}

const toSeller = (row: SellerRow): Seller => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

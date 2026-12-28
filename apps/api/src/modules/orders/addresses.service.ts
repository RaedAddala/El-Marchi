import {
  MAX_ADDRESSES,
  ORDER_PROBLEM_CODES,
  PROBLEM_CODES,
  type Address,
  type CreateAddress,
  type Page,
  type PageQuery,
  type UpdateAddress,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import { Db } from '../../platform/db/db.js';
import { toPage } from '../../platform/db/listing.js';
import { ProblemException } from '../../platform/http/problem.js';
import { PlacesService } from '../shipping/index.js';
import {
  deleteAddress,
  findAddress,
  insertAddress,
  selectAddresses,
  updateAddress,
  type AddressRow,
} from './addresses.queries.js';

@Injectable()
export class AddressesService {
  constructor(
    private readonly db: Db,
    private readonly places: PlacesService,
  ) {}

  async list(userId: string, query: PageQuery): Promise<Page<Address>> {
    const { rows, total } = await selectAddresses(this.db.tx, userId, query);
    return toPage(rows.map(toAddress), { total }, query);
  }

  async read(userId: string, id: string): Promise<Address> {
    return found(await findAddress(this.db.tx, userId, id));
  }

  async create(userId: string, address: CreateAddress): Promise<Address> {
    this.places.requireRegion(address.region);
    const { total } = await selectAddresses(this.db.tx, userId, { page: 1, pageSize: 1 });
    if (total >= MAX_ADDRESSES) {
      throw new ProblemException(409, ORDER_PROBLEM_CODES.tooManyAddresses, {
        params: { max: MAX_ADDRESSES },
      });
    }
    return toAddress(await insertAddress(this.db.tx, { userId, ...address }));
  }

  async update(userId: string, id: string, change: UpdateAddress): Promise<Address> {
    if (change.region !== undefined) this.places.requireRegion(change.region);
    return found(await updateAddress(this.db.tx, userId, id, change));
  }

  async delete(userId: string, id: string): Promise<void> {
    if (await deleteAddress(this.db.tx, userId, id)) return;
    throw new ProblemException(404, PROBLEM_CODES.notFound);
  }
}

function found(row: AddressRow | undefined): Address {
  if (!row) throw new ProblemException(404, PROBLEM_CODES.notFound);
  return toAddress(row);
}

const toAddress = ({ createdAt, updatedAt, ...address }: AddressRow): Address => ({
  ...address,
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});

import {
  MAX_ADDRESSES,
  ORDER_PROBLEM_CODES,
  type Address,
  type Created,
  type CreateAddress,
  type Delivery,
  type Page,
  type PageQuery,
  type UpdateAddress,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import { Db } from '../../platform/db/db.js';
import { toPage } from '../../platform/db/listing.js';
import { notFound, refused } from '../../platform/http/problem.js';
import { PlacesService } from '../shipping/index.js';
import {
  countAddresses,
  deleteAddress,
  findAddress,
  insertAddress,
  selectAddresses,
  updateAddress,
} from './addresses.queries.js';

@Injectable()
export class AddressesService {
  constructor(
    private readonly db: Db,
    private readonly places: PlacesService,
  ) {}

  async list(userId: string, query: PageQuery): Promise<Page<Address>> {
    const { rows, total } = await selectAddresses(this.db.tx, userId, query);
    return toPage(rows, { total }, query);
  }

  async delivery(userId: string, id: string): Promise<Delivery> {
    const address = await findAddress(
      this.db.tx,
      userId,
      id,
      'name',
      'phone',
      'line1',
      'line2',
      'city',
      'region',
      'postalCode',
    );
    if (!address) throw notFound();
    return address;
  }

  async create(userId: string, address: CreateAddress): Promise<Created> {
    this.places.requireRegion(address.region);
    if ((await countAddresses(this.db.tx, userId)) >= MAX_ADDRESSES) {
      throw refused(ORDER_PROBLEM_CODES.tooManyAddresses, { max: MAX_ADDRESSES });
    }
    return insertAddress(this.db.tx, { userId, ...address });
  }

  async update(userId: string, id: string, change: UpdateAddress): Promise<void> {
    if (change.region !== undefined) this.places.requireRegion(change.region);
    if (!(await updateAddress(this.db.tx, userId, id, change))) throw notFound();
  }

  async delete(userId: string, id: string): Promise<void> {
    if (await deleteAddress(this.db.tx, userId, id)) return;
    throw notFound();
  }
}

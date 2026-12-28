import {
  addressSchema,
  createAddressSchema,
  pageQuerySchema,
  updateAddressSchema,
  type Address,
  type CreateAddress,
  type Page,
  type PageQuery,
  type UpdateAddress,
} from '@el-marchi/contracts';
import { Controller } from '@nestjs/common';
import { Require } from '../../platform/auth/access.js';
import { CurrentUser } from '../../platform/auth/current-user.js';
import { resource } from '../../platform/http/resource.js';
import { AddressesService } from './addresses.service.js';

const addresses = resource({ path: 'me/addresses', schema: addressSchema });

@Controller(addresses.path)
export class AddressesController {
  constructor(private readonly addresses: AddressesService) {}

  @addresses.List({ query: pageQuerySchema })
  @Require('read', 'Account')
  list(query: PageQuery, @CurrentUser() user: CurrentUser): Promise<Page<Address>> {
    return this.addresses.list(user.id, query);
  }

  @addresses.Create({ body: createAddressSchema })
  @Require('update', 'Account')
  create(body: CreateAddress, @CurrentUser() user: CurrentUser): Promise<Address> {
    return this.addresses.create(user.id, body);
  }

  @addresses.Update({ body: updateAddressSchema })
  @Require('update', 'Account')
  update(id: string, body: UpdateAddress, @CurrentUser() user: CurrentUser): Promise<Address> {
    return this.addresses.update(user.id, id, body);
  }

  @addresses.Delete()
  @Require('update', 'Account')
  delete(id: string, @CurrentUser() user: CurrentUser): Promise<void> {
    return this.addresses.delete(user.id, id);
  }
}

import {
  addressSchema,
  createAddressSchema,
  pageQuerySchema,
  updateAddressSchema,
  type Address,
  type Created,
  type CreateAddress,
  type Page,
  type PageQuery,
  type UpdateAddress,
} from '@el-marchi/contracts';
import { Controller, Patch } from '@nestjs/common';
import { Require } from '../../platform/auth/access.js';
import { CurrentUser } from '../../platform/auth/current-user.js';
import { resource } from '../../platform/http/resource.js';
import { ReturnsNothing } from '../../platform/http/response.js';
import { IdParam, ValidBody } from '../../platform/http/validation.js';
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
  create(body: CreateAddress, @CurrentUser() user: CurrentUser): Promise<Created> {
    return this.addresses.create(user.id, body);
  }

  @Patch(':id')
  @Require('update', 'Account')
  @ReturnsNothing()
  update(
    @IdParam() id: string,
    @ValidBody(updateAddressSchema) body: UpdateAddress,
    @CurrentUser() user: CurrentUser,
  ): Promise<void> {
    return this.addresses.update(user.id, id, body);
  }

  @addresses.Delete()
  @Require('update', 'Account')
  delete(id: string, @CurrentUser() user: CurrentUser): Promise<void> {
    return this.addresses.delete(user.id, id);
  }
}

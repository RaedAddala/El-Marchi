import {
  createdSchema,
  createSellerSchema,
  listManagedSellersQuerySchema,
  managedSellerSchema,
  pageQuerySchema,
  pageSchema,
  sellerSchema,
  sellerSummarySchema,
  updateSellerSchema,
  type Created,
  type CreateSeller,
  type ListManagedSellersQuery,
  type ManagedSeller,
  type Page,
  type PageQuery,
  type Seller,
  type SellerSummary,
  type UpdateSeller,
} from '@el-marchi/contracts';
import { Controller, Get } from '@nestjs/common';
import { Public, Require } from '../../platform/auth/access.js';
import { Client, type ClientInfo } from '../../platform/auth/client.js';
import { CurrentUser } from '../../platform/auth/current-user.js';
import { PublicCache } from '../../platform/http/caching.js';
import { resource } from '../../platform/http/resource.js';
import { Returns } from '../../platform/http/response.js';
import { ValidQuery } from '../../platform/http/validation.js';
import { SellersService } from './sellers.service.js';

const sellers = resource({ path: 'sellers', schema: sellerSchema });

@Controller(sellers.path)
export class SellersController {
  constructor(private readonly sellers: SellersService) {}

  @sellers.List({ query: pageQuerySchema, item: sellerSummarySchema })
  @Public()
  @PublicCache({ maxAge: 60, staleFor: 300 })
  list(query: PageQuery): Promise<Page<SellerSummary>> {
    return this.sellers.list(query);
  }

  @Get('managed')
  @Require('read', 'Seller')
  @Returns(pageSchema(managedSellerSchema))
  listManaged(
    @ValidQuery(listManagedSellersQuerySchema) query: ListManagedSellersQuery,
  ): Promise<Page<ManagedSeller>> {
    return this.sellers.listManaged(query);
  }

  @sellers.Read()
  @Require('read', 'Seller')
  read(id: string): Promise<Seller> {
    return this.sellers.read(id);
  }

  @sellers.Create({ body: createSellerSchema })
  @Require('create', 'Seller')
  create(
    body: CreateSeller,
    @CurrentUser() actor: CurrentUser,
    @Client() client: ClientInfo,
  ): Promise<Created> {
    return this.sellers.create(body, { actor, client });
  }

  @sellers.Update({ body: updateSellerSchema })
  @Require('update', 'Seller')
  update(
    id: string,
    body: UpdateSeller,
    @CurrentUser() actor: CurrentUser,
    @Client() client: ClientInfo,
  ): Promise<Seller> {
    return this.sellers.update(id, body, { actor, client });
  }

  @sellers.Action('suspend')
  @Require('update', 'Seller')
  suspend(id: string): Promise<Seller> {
    return this.sellers.act(id, 'suspend');
  }

  @sellers.Action('reopen')
  @Require('update', 'Seller')
  reopen(id: string): Promise<Seller> {
    return this.sellers.act(id, 'reopen');
  }
}

@Controller('me/shop')
export class MyShopController {
  constructor(private readonly sellers: SellersService) {}

  @Get()
  @Require('read', 'Product')
  @Returns(createdSchema)
  read(@CurrentUser() user: CurrentUser): Promise<Created> {
    return this.sellers.shopOf(user.id);
  }
}

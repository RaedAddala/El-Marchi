import {
  listSellerOrdersQuerySchema,
  managedOrderSchema,
  orderSchema,
  orderSummarySchema,
  pageQuerySchema,
  sellerOrderSchema,
  sellerOrderSummarySchema,
  type ListSellerOrdersQuery,
  type ManagedOrder,
  type Order,
  type OrderSummary,
  type Page,
  type PageQuery,
  type SellerOrder,
  type SellerOrderSummary,
} from '@el-marchi/contracts';
import { Controller, Post } from '@nestjs/common';
import { Require } from '../../platform/auth/access.js';
import { CurrentUser } from '../../platform/auth/current-user.js';
import { resource } from '../../platform/http/resource.js';
import { ReturnsNothing } from '../../platform/http/response.js';
import { IdParam } from '../../platform/http/validation.js';
import { OrdersService } from './orders.service.js';

const mine = resource({ path: 'me/orders', schema: orderSchema });

@Controller(mine.path)
export class MyOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @mine.List({ query: pageQuerySchema, item: orderSummarySchema })
  @Require('read', 'Account')
  list(query: PageQuery, @CurrentUser() user: CurrentUser): Promise<Page<OrderSummary>> {
    return this.orders.list(user.id, query);
  }

  @mine.Read()
  @Require('read', 'Account')
  read(id: string, @CurrentUser() user: CurrentUser): Promise<Order> {
    return this.orders.read(user.id, id);
  }

  @mine.Action('cancel')
  @Require('update', 'Account')
  cancel(id: string, @CurrentUser() user: CurrentUser): Promise<Order> {
    return this.orders.cancel(user.id, id);
  }
}

const orders = resource({ path: 'orders', schema: managedOrderSchema });

@Controller(orders.path)
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @orders.Read()
  @Require('read', 'Payment')
  read(id: string): Promise<ManagedOrder> {
    return this.orders.readManaged(id);
  }

  @Post(':id/confirm-payment')
  @Require('update', 'Payment')
  @ReturnsNothing()
  confirmPayment(@IdParam() id: string): Promise<void> {
    return this.orders.confirmPayment(id);
  }
}

const sellerOrders = resource({ path: 'seller-orders', schema: sellerOrderSchema });

@Controller(sellerOrders.path)
export class SellerOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @sellerOrders.List({ query: listSellerOrdersQuerySchema, item: sellerOrderSummarySchema })
  @Require('read', 'Order')
  list(
    query: ListSellerOrdersQuery,
    @CurrentUser() worker: CurrentUser,
  ): Promise<Page<SellerOrderSummary>> {
    return this.orders.listParts(query, worker);
  }

  @sellerOrders.Read()
  @Require('read', 'Order')
  read(id: string, @CurrentUser() worker: CurrentUser): Promise<SellerOrder> {
    return this.orders.readPart(id, worker);
  }

  @sellerOrders.Action('confirm')
  @Require('update', 'Order')
  confirm(id: string, @CurrentUser() worker: CurrentUser): Promise<SellerOrder> {
    return this.orders.act(id, 'confirm', worker);
  }

  @sellerOrders.Action('ship')
  @Require('update', 'Order')
  ship(id: string, @CurrentUser() worker: CurrentUser): Promise<SellerOrder> {
    return this.orders.act(id, 'ship', worker);
  }

  @sellerOrders.Action('deliver')
  @Require('update', 'Order')
  deliver(id: string, @CurrentUser() worker: CurrentUser): Promise<SellerOrder> {
    return this.orders.act(id, 'deliver', worker);
  }

  @sellerOrders.Action('cancel')
  @Require('update', 'Order')
  cancel(id: string, @CurrentUser() worker: CurrentUser): Promise<SellerOrder> {
    return this.orders.act(id, 'cancel', worker);
  }
}

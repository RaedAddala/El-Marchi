import type { Order, OrderItem, Parcel, SellerOrder } from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import { Db } from '../../platform/db/db.js';
import { ProductsService, type Offer } from '../catalog/index.js';
import {
  selectItems,
  selectOrders,
  selectParts,
  type OrderItemRow,
  type OrderRow,
  type SellerOrderRow,
} from './orders.queries.js';

/** Rows of the database as the contracts have them, many at a time. */
@Injectable()
export class OrderReader {
  constructor(
    private readonly db: Db,
    private readonly products: ProductsService,
  ) {}

  async orders(rows: readonly OrderRow[]): Promise<Order[]> {
    const parts = await selectParts(
      this.db.tx,
      rows.map(({ id }) => id),
    );
    const parcels = await this.parcels(parts, rows);
    return rows.map((order) => {
      const own = parts.filter(({ orderId }) => orderId === order.id);
      return toOrder(
        order,
        own.map(({ id }) => parcels.get(id)).filter((parcel) => parcel !== undefined),
      );
    });
  }

  async sellerOrders(parts: readonly SellerOrderRow[]): Promise<SellerOrder[]> {
    const rows = await selectOrders(this.db.tx, [...new Set(parts.map(({ orderId }) => orderId))]);
    const orders = new Map(rows.map((order) => [order.id, order]));
    const parcels = await this.parcels(parts, rows);
    return parts.flatMap(({ id, orderId }) => {
      const [order, parcel] = [orders.get(orderId), parcels.get(id)];
      return order && parcel ? [{ ...parcel, orderId, ...shared(order) }] : [];
    });
  }

  private async parcels(
    parts: readonly SellerOrderRow[],
    orders: readonly OrderRow[],
  ): Promise<ReadonlyMap<string, Parcel>> {
    const items = await selectItems(
      this.db.tx,
      parts.map(({ id }) => id),
    );
    const ids = [...new Set(items.map(({ productId }) => productId))];
    // Only for the pictures and the way there: the names are those that were ordered.
    const offers = await this.products.offers(ids, orders[0]?.locale ?? '');
    const currencies = new Map(orders.map(({ id, currency }) => [id, currency]));
    return new Map(
      parts.map((part) => {
        const money = moneyIn(currencies.get(part.orderId) ?? '');
        const own = items.filter(({ sellerOrderId }) => sellerOrderId === part.id);
        const slug = offers.get(own[0]?.productId ?? '')?.product.seller.slug ?? '';
        const parcel: Parcel = {
          id: part.id,
          shop: { slug, name: part.shopName },
          status: part.status,
          items: own.flatMap((item) => toItem(item, offers.get(item.productId), money)),
          shipping: money(part.shippingMinor),
          total: money(part.subtotalMinor + part.shippingMinor),
        };
        return [part.id, parcel];
      }),
    );
  }
}

export const moneyIn =
  (currency: string) =>
  (amount: number): { amount: number; currency: string } => ({ amount, currency });

function toItem(
  { productId, name, locale, priceMinor, quantity }: OrderItemRow,
  offer: Offer | undefined,
  money: ReturnType<typeof moneyIn>,
): OrderItem[] {
  if (!offer) return [];
  const { slug, image } = offer.product;
  const [price, total] = [money(priceMinor), money(priceMinor * quantity)];
  return [{ productId, slug, name, locale, image, price, quantity, total }];
}

const shared = (order: OrderRow) => ({
  number: order.number,
  paymentStatus: order.paymentStatus,
  paymentMethod: order.paymentMethod,
  delivery: order.delivery,
  createdAt: order.createdAt.toISOString(),
});

/** What is paid elsewhere, and not by a transfer. */
export const isPaidOnline = (
  order: Pick<OrderRow, 'paymentStatus' | 'paymentInstructions'>,
): boolean => order.paymentStatus === 'unpaid' && order.paymentInstructions === null;

export const canBePaid = (order: OrderRow, now: Date): boolean =>
  isPaidOnline(order) && order.payBy !== null && order.payBy > now;

/** Until a shop has begun with it. */
export const canBeCancelled = (
  { paymentStatus }: Pick<OrderRow, 'paymentStatus'>,
  parts: readonly Pick<SellerOrderRow, 'status'>[],
): boolean =>
  paymentStatus !== 'cancelled' &&
  paymentStatus !== 'refunded' &&
  parts.some(({ status }) => status === 'pending') &&
  parts.every(({ status }) => status === 'pending' || status === 'cancelled');

function toOrder(order: OrderRow, parcels: Parcel[]): Order {
  const money = moneyIn(order.currency);
  const cancelled = parcels.filter(({ status }) => status === 'cancelled');
  const isUnpaid = order.paymentStatus === 'unpaid';
  return {
    id: order.id,
    ...shared(order),
    paymentInstructions: isUnpaid ? order.paymentInstructions : null,
    payBy: isUnpaid ? (order.payBy?.toISOString() ?? null) : null,
    canBePaid: canBePaid(order, new Date()),
    parcels,
    subtotal: money(order.subtotalMinor),
    shipping: money(order.shippingMinor),
    total: money(order.totalMinor),
    tax: order.taxMinor === null ? null : money(order.taxMinor),
    cancelled: money(cancelled.reduce((sum, { total }) => sum + total.amount, 0)),
    refunded: money(order.refundedMinor),
    canBeCancelled: canBeCancelled(order, parcels),
  };
}

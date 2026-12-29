import type {
  ManagedOrder,
  Money,
  Order,
  OrderSummary,
  SellerOrder,
  SellerOrderSummary,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import { Db } from '../../platform/db/db.js';
import { ProductsService } from '../catalog/index.js';
import {
  selectItems,
  selectParts,
  type OrderItemRow,
  type OrderRow,
  type SellerOrderRow,
} from './orders.queries.js';

export const LISTED = [
  'id',
  'number',
  'createdAt',
  'paymentStatus',
  'totalMinor',
  'currency',
] as const;

export const SHOWN = [
  ...LISTED,
  'paymentMethod',
  'paymentInstructions',
  'payBy',
  'delivery',
  'taxMinor',
  'refundedMinor',
] as const;

export const MANAGED = [
  'id',
  'paymentStatus',
  'paymentInstructions',
  'totalMinor',
  'refundedMinor',
  'currency',
] as const;

const PART = ['id', 'orderId', 'shopName', 'status'] as const;
const FEES = ['subtotalMinor', 'shippingMinor'] as const;

type Row<Names extends readonly (keyof OrderRow)[]> = Pick<OrderRow, Names[number]>;
type ListedPart = Pick<SellerOrderRow, 'id' | 'shopName' | (typeof FEES)[number]> &
  Pick<OrderRow, 'number' | 'paymentStatus' | 'currency' | 'createdAt'> &
  Pick<SellerOrderSummary, 'state'>;

@Injectable()
export class OrderReader {
  constructor(
    private readonly db: Db,
    private readonly products: ProductsService,
  ) {}

  async list(rows: readonly Row<typeof LISTED>[]): Promise<OrderSummary[]> {
    const parts = await selectParts(this.db.tx, idsOf(rows), ...PART);
    const items = await selectItems(this.db.tx, idsOf(parts), 'sellerOrderId', 'productId', 'name');
    const cards = await this.products.cardsOf(productsOf(items));
    return rows.map((order) => ({
      id: order.id,
      number: order.number,
      createdAt: order.createdAt.toISOString(),
      total: moneyIn(order.currency)(order.totalMinor),
      parcels: parts
        .filter(({ orderId }) => orderId === order.id)
        .map((part) => ({
          ...parcelOf(part, order),
          items: items
            .filter(({ sellerOrderId }) => sellerOrderId === part.id)
            .map(({ productId, name }) => ({
              ...{ productId, name },
              image: cards.get(productId)?.image ?? null,
            })),
        })),
    }));
  }

  async read(rows: readonly Row<typeof SHOWN>[]): Promise<Order[]> {
    const parts = await selectParts(this.db.tx, idsOf(rows), ...PART, ...FEES);
    const items = await selectItems(this.db.tx, idsOf(parts), 'sellerOrderId', ...SOLD);
    const cards = await this.products.cardsOf(productsOf(items));
    return rows.map((order) => {
      const money = moneyIn(order.currency);
      const own = parts.filter(({ orderId }) => orderId === order.id);
      const cancelled = own.filter(({ status }) => status === 'cancelled');
      const isUnpaid = order.paymentStatus === 'unpaid';
      return {
        id: order.id,
        number: order.number,
        paymentStatus: order.paymentStatus,
        paymentMethod: order.paymentMethod,
        delivery: order.delivery,
        createdAt: order.createdAt.toISOString(),
        paymentInstructions: isUnpaid ? order.paymentInstructions : null,
        payBy: isUnpaid ? (order.payBy?.toISOString() ?? null) : null,
        canBePaid: canBePaid(order, new Date()),
        parcels: own.map((part) => ({
          ...parcelOf(part, order),
          items: items
            .filter(({ sellerOrderId }) => sellerOrderId === part.id)
            .map((item) => ({
              ...soldOf(item, money),
              slug: cards.get(item.productId)?.slug ?? '',
              image: cards.get(item.productId)?.image ?? null,
            })),
          shipping: money(part.shippingMinor),
        })),
        total: money(order.totalMinor),
        tax: order.taxMinor === null ? null : money(order.taxMinor),
        cancelled: money(cancelled.reduce((sum, part) => sum + totalOf(part), 0)),
        refunded: money(order.refundedMinor),
        canBeCancelled: canBeCancelled(order, own),
      };
    });
  }

  async managed(order: Row<typeof MANAGED>): Promise<ManagedOrder> {
    const money = moneyIn(order.currency);
    const parts = await selectParts(this.db.tx, [order.id], 'id', 'shopName', 'status', ...FEES);
    return {
      id: order.id,
      paymentStatus: order.paymentStatus,
      total: money(order.totalMinor),
      refunded: money(order.refundedMinor),
      canConfirmPayment: isConfirmedByHand(order),
      parcels: parts.map((part) => ({ ...parcelOf(part, order), total: money(totalOf(part)) })),
    };
  }

  async sellerOrder(
    part: ListedPart &
      Pick<SellerOrderRow, 'orderId'> &
      Pick<OrderRow, 'paymentMethod' | 'delivery'>,
  ): Promise<SellerOrder> {
    const money = moneyIn(part.currency);
    const items = await selectItems(this.db.tx, [part.id], ...SOLD);
    return {
      ...listedPart(part),
      orderId: part.orderId,
      paymentMethod: part.paymentMethod,
      delivery: part.delivery,
      items: items.map((item) => soldOf(item, money)),
      shipping: money(part.shippingMinor),
    };
  }
}

const SOLD = ['productId', 'name', 'locale', 'priceMinor', 'quantity'] as const;

const idsOf = (rows: readonly { readonly id: string }[]): string[] => rows.map(({ id }) => id);

const productsOf = (items: readonly Pick<OrderItemRow, 'productId'>[]): string[] => [
  ...new Set(items.map(({ productId }) => productId)),
];

export const totalOf = (part: Pick<SellerOrderRow, (typeof FEES)[number]>): number =>
  part.subtotalMinor + part.shippingMinor;

export const moneyIn =
  (currency: string) =>
  (amount: number): Money => ({ amount, currency });

const soldOf = (
  { productId, name, locale, priceMinor, quantity }: Pick<OrderItemRow, (typeof SOLD)[number]>,
  money: ReturnType<typeof moneyIn>,
) => ({
  ...{ productId, name, locale, quantity },
  price: money(priceMinor),
  total: money(priceMinor * quantity),
});

const parcelOf = (
  { id, shopName, status }: Pick<SellerOrderRow, 'id' | 'shopName' | 'status'>,
  { paymentStatus }: Pick<OrderRow, 'paymentStatus'>,
) => {
  const isAwaiting = status === 'pending' && paymentStatus === 'unpaid';
  return {
    id,
    shop: { name: shopName },
    state: isAwaiting ? ('awaiting_payment' as const) : status,
  };
};

export const listedPart = (part: ListedPart): SellerOrderSummary => ({
  id: part.id,
  shop: { name: part.shopName },
  state: part.state,
  total: moneyIn(part.currency)(totalOf(part)),
  number: part.number,
  paymentStatus: part.paymentStatus,
  createdAt: part.createdAt.toISOString(),
});

type Payable = Pick<OrderRow, 'paymentStatus' | 'paymentInstructions'>;

export const isPaidOnline = (order: Payable): boolean =>
  order.paymentStatus === 'unpaid' && order.paymentInstructions === null;

export const isConfirmedByHand = (order: Payable): boolean =>
  order.paymentStatus === 'unpaid' && order.paymentInstructions !== null;

export const canBePaid = (order: Payable & Pick<OrderRow, 'payBy'>, now: Date): boolean =>
  isPaidOnline(order) && order.payBy !== null && order.payBy > now;

export const canBeCancelled = (
  { paymentStatus }: Pick<OrderRow, 'paymentStatus'>,
  parts: readonly Pick<SellerOrderRow, 'status'>[],
): boolean =>
  paymentStatus !== 'refunded' &&
  parts.some(({ status }) => status === 'pending') &&
  parts.every(({ status }) => status === 'pending' || status === 'cancelled');

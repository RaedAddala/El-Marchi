import {
  ORDER_PROBLEM_CODES,
  type Delivery,
  type PlacedOrder,
  type Quote,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { InjectConfig, type Config } from '../../platform/config/config.js';
import { Db } from '../../platform/db/db.js';
import { refused } from '../../platform/http/problem.js';
import { CartService } from '../cart/index.js';
import { ProductsService } from '../catalog/index.js';
import { ShippingService, type Rate } from '../shipping/index.js';
import { AddressesService } from './addresses.service.js';
import { OrderMailService } from './order-mail.service.js';
import { isPaidOnline, moneyIn } from './order-reader.js';
import { findPlaced, insertItems, insertOrder, insertSellerOrders } from './orders.queries.js';
import { OrdersService } from './orders.service.js';

export interface PaymentTerms {
  readonly status: 'unpaid' | 'to_collect';
  readonly instructions: string | null;
  readonly payBy: Date | null;
}

interface Placing {
  readonly userId: string;
  readonly addressId: string;
  readonly locale: string;
  readonly key: string;
  readonly total: number;
  readonly payment: PaymentTerms & { readonly method: string };
}

interface Line {
  readonly productId: string;
  readonly name: string;
  readonly locale: string;
  readonly priceMinor: number;
  readonly quantity: number;
}

interface Part {
  readonly sellerId: string;
  readonly shop: { readonly name: string };
  readonly items: Line[];
  readonly rate: Rate | undefined;
}

interface Draft {
  readonly parts: readonly Part[];
  readonly total: number;
  readonly tax: number | null;
  readonly problem: string | null;
}

type Lines = Awaited<ReturnType<CartService['linesOf']>>;

const NUMBER_SIGNS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

const sum = (amounts: readonly number[]): number => amounts.reduce((all, one) => all + one, 0);

@Injectable()
export class PlacementService {
  constructor(
    private readonly db: Db,
    private readonly cart: CartService,
    private readonly products: ProductsService,
    private readonly shipping: ShippingService,
    private readonly addresses: AddressesService,
    private readonly orders: OrdersService,
    private readonly mail: OrderMailService,
    @InjectConfig() private readonly config: Config,
  ) {}

  async quote(
    userId: string,
    addressId: string,
    locale: string,
  ): Promise<Omit<Quote, 'paymentMethods'>> {
    const address = await this.addresses.delivery(userId, addressId);
    const draft = await this.draft(await this.cart.linesOf(userId), address, locale);
    const money = moneyIn(this.config.store.currency);
    return {
      parcels: draft.parts.map(({ shop, items, rate }) => ({
        shop,
        items: items.map(({ priceMinor, quantity, ...item }) => ({
          ...item,
          quantity,
          total: money(priceMinor * quantity),
        })),
        zone: rate?.zone ?? null,
        shipping: rate ? money(rate.feeMinor) : null,
      })),
      total: money(draft.total),
      tax: draft.tax === null ? null : money(draft.tax),
      problem: draft.problem,
    };
  }

  async place(placing: Placing): Promise<PlacedOrder> {
    const { userId, key, locale, payment } = placing;
    const id = await this.db.transaction(async () => {
      // A second request with the same key waits here, and then finds the order.
      const lines = await this.cart.holdLinesOf(userId);
      const placed = await findPlaced(this.db.tx, userId, key);
      if (placed !== undefined) return placed;

      const delivery = await this.addresses.delivery(userId, placing.addressId);
      await this.products.hold(lines.map(({ productId }) => productId));
      const draft = await this.draft(lines, delivery, locale);
      if (draft.problem !== null) throw refused(draft.problem);
      if (draft.total !== placing.total) throw refused(ORDER_PROBLEM_CODES.totalChanged);
      const orderId = await this.store(placing, delivery, draft);
      await this.cart.empty(userId);
      const { status: paymentStatus, instructions: paymentInstructions } = payment;
      if (!isPaidOnline({ paymentStatus, paymentInstructions })) await this.mail.confirm(orderId);
      return orderId;
    });
    return this.orders.readPlaced(userId, id);
  }

  private async draft(
    lines: Lines,
    destination: { readonly region: string | null; readonly city: string },
    locale: string,
  ): Promise<Draft> {
    const offers = await this.products.toOrder(
      lines.map(({ productId }) => productId),
      locale,
    );
    const { currency } = this.config.store;
    let isChanged = false;
    const bySeller = new Map<string, Omit<Part, 'rate'>>();
    for (const { productId, quantity } of lines) {
      const offer = offers.get(productId);
      const isThere =
        offer?.isOnSale === true && offer.stock >= quantity && offer.currency === currency;
      if (!isThere) {
        isChanged = true;
        continue;
      }
      const { sellerId, shopName, name, locale: nameLocale, priceMinor } = offer;
      const part = bySeller.get(sellerId) ?? { sellerId, shop: { name: shopName }, items: [] };
      part.items.push({ productId, name, locale: nameLocale, priceMinor, quantity });
      bySeller.set(sellerId, part);
    }
    const rates = await this.shipping.rates([...bySeller.keys()], destination);
    const parts = Array.from(bySeller.values(), (part) => ({
      ...part,
      rate: rates.get(part.sellerId),
    }));

    let problem: string | null = null;
    if (lines.length === 0) problem = ORDER_PROBLEM_CODES.cartEmpty;
    else if (isChanged) problem = ORDER_PROBLEM_CODES.cartChanged;
    else if (parts.some(({ rate }) => !rate)) problem = ORDER_PROBLEM_CODES.notDelivered;
    const total = sum(parts.map((part) => subtotalOf(part) + feeOf(part)));
    return { parts, problem, total, tax: this.taxIn(total) };
  }

  private taxIn(total: number): number | null {
    const { taxRate } = this.config.store;
    // Prices include tax: 19 of 119.
    return taxRate === undefined ? null : Math.round((total * taxRate) / (100 + taxRate));
  }

  private async store(
    { userId, locale, key, payment }: Placing,
    delivery: Delivery,
    draft: Draft,
  ): Promise<string> {
    const { tx } = this.db;
    const orderId = await insertOrder(tx, {
      number: newNumber(),
      userId,
      locale,
      paymentStatus: payment.status,
      paymentMethod: payment.method,
      paymentInstructions: payment.instructions,
      payBy: payment.payBy,
      delivery,
      currency: this.config.store.currency,
      totalMinor: draft.total,
      taxMinor: draft.tax,
      idempotencyKey: key,
    });
    const parts = await insertSellerOrders(
      tx,
      draft.parts.map((part) => ({
        orderId,
        sellerId: part.sellerId,
        shopName: part.shop.name,
        subtotalMinor: subtotalOf(part),
        shippingMinor: feeOf(part),
      })),
    );
    const items = draft.parts.flatMap(({ sellerId, items: own }) =>
      parts
        .filter((part) => part.sellerId === sellerId)
        .flatMap(({ id: sellerOrderId }) => own.map((item) => ({ sellerOrderId, ...item }))),
    );
    await insertItems(tx, items);
    await this.products.changeStock(
      items.map(({ productId, quantity }) => ({ productId, change: -quantity })),
    );
    return orderId;
  }
}

const subtotalOf = ({ items }: Pick<Part, 'items'>): number =>
  sum(items.map(({ priceMinor, quantity }) => priceMinor * quantity));

const feeOf = ({ rate }: Pick<Part, 'rate'>): number => rate?.feeMinor ?? 0;

function newNumber(): string {
  const signs = Array.from({ length: 8 }, () => NUMBER_SIGNS[randomInt(NUMBER_SIGNS.length)]);
  return `${signs.slice(0, 4).join('')}-${signs.slice(4).join('')}`;
}

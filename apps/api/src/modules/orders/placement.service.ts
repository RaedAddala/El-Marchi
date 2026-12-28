import {
  ORDER_PROBLEM_CODES,
  type Delivery,
  type Order,
  type OrderItem,
  type Quote,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { InjectConfig, type Config } from '../../platform/config/config.js';
import { Db } from '../../platform/db/db.js';
import { ProblemException } from '../../platform/http/problem.js';
import { CartService } from '../cart/index.js';
import { ProductsService } from '../catalog/index.js';
import { ShippingService, type Rate } from '../shipping/index.js';
import { AddressesService } from './addresses.service.js';
import { OrderMailService } from './order-mail.service.js';
import { moneyIn } from './order-reader.js';
import {
  findOrderOf,
  insertItems,
  insertMovements,
  insertOrder,
  insertSellerOrder,
} from './orders.queries.js';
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
  /** Of the request: the same one again is answered with the first order. */
  readonly key: string;
  readonly total: number;
  readonly payment: PaymentTerms & { readonly method: string };
}

interface Part {
  readonly sellerId: string;
  readonly shop: { readonly slug: string; readonly name: string };
  readonly items: OrderItem[];
  readonly rate: Rate | undefined;
}

interface Sums {
  readonly subtotal: number;
  readonly shipping: number;
  readonly total: number;
  readonly tax: number | null;
}

interface Draft extends Sums {
  readonly parts: readonly Part[];
  readonly problem: string | null;
}

type Lines = Awaited<ReturnType<CartService['linesOf']>>;

/** Without what is easily taken for something else: 0 and O, 1, I and L. */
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
    const address = await this.addresses.read(userId, addressId);
    const draft = await this.draft(await this.cart.linesOf(userId), address, locale);
    const money = moneyIn(this.config.store.currency);
    return {
      parcels: draft.parts.map(({ shop, items, rate }) => ({
        shop,
        items,
        zone: rate?.zone ?? null,
        shipping: rate ? money(rate.feeMinor) : null,
      })),
      subtotal: money(draft.subtotal),
      shipping: money(draft.shipping),
      total: money(draft.total),
      tax: draft.tax === null ? null : money(draft.tax),
      problem: draft.problem,
    };
  }

  async place(placing: Placing): Promise<Order> {
    const { userId, key, locale } = placing;
    const id = await this.db.transaction(async () => {
      // A second request with the same key waits here, and then finds the order.
      const lines = await this.cart.holdLinesOf(userId);
      const placed = await findOrderOf(this.db.tx, userId, { idempotencyKey: key });
      if (placed) return placed.id;

      const address = await this.addresses.read(userId, placing.addressId);
      await this.products.hold(lines.map(({ productId }) => productId));
      const draft = await this.draft(lines, address, locale);
      if (draft.problem !== null) throw new ProblemException(409, draft.problem);
      if (draft.total !== placing.total) {
        throw new ProblemException(409, ORDER_PROBLEM_CODES.totalChanged);
      }
      const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...delivery } = address;
      const order = await this.store(placing, delivery, draft);
      await this.cart.empty(userId);
      // One that is paid online is confirmed when it is paid.
      if (placing.payment.status !== 'unpaid' || placing.payment.instructions !== null) {
        await this.mail.confirm(order);
      }
      return order;
    });
    return this.orders.read(userId, id);
  }

  private async draft(
    lines: Lines,
    destination: { readonly region: string | null; readonly city: string },
    locale: string,
  ): Promise<Draft> {
    const offers = await this.products.offers(
      lines.map(({ productId }) => productId),
      locale,
    );
    const { currency } = this.config.store;
    const money = moneyIn(currency);
    let isChanged = false;
    const bySeller = new Map<string, Omit<Part, 'rate'>>();
    for (const { productId, quantity } of lines) {
      const offer = offers.get(productId);
      const isThere =
        offer?.isAvailable === true &&
        offer.product.stock >= quantity &&
        offer.product.price.currency === currency;
      if (!isThere) {
        isChanged = true;
        continue;
      }
      const { slug, name, locale: nameLocale, image, price, seller } = offer.product;
      const { sellerId } = offer;
      const part = bySeller.get(sellerId) ?? { sellerId, shop: seller, items: [] };
      const total = money(price.amount * quantity);
      part.items.push({ productId, slug, name, locale: nameLocale, image, price, quantity, total });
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
    return { parts, problem, ...this.sums(parts) };
  }

  private sums(parts: readonly Part[]): Sums {
    const subtotal = sum(parts.map(subtotalOf));
    const shipping = sum(parts.map(({ rate }) => rate?.feeMinor ?? 0));
    const total = subtotal + shipping;
    const { taxRate } = this.config.store;
    // Already within the price: 19 of 119.
    const tax = taxRate === undefined ? null : Math.round((total * taxRate) / (100 + taxRate));
    return { subtotal, shipping, total, tax };
  }

  private async store(
    { userId, locale, key, payment }: Placing,
    delivery: Delivery,
    draft: Draft,
  ): Promise<string> {
    const { tx } = this.db;
    const order = await insertOrder(tx, {
      number: newNumber(),
      userId,
      locale,
      paymentStatus: payment.status,
      paymentMethod: payment.method,
      paymentInstructions: payment.instructions,
      payBy: payment.payBy,
      delivery,
      currency: this.config.store.currency,
      subtotalMinor: draft.subtotal,
      shippingMinor: draft.shipping,
      totalMinor: draft.total,
      taxMinor: draft.tax,
      idempotencyKey: key,
    });
    for (const part of draft.parts) {
      // eslint-disable-next-line no-await-in-loop -- one connection, and a handful of shops
      const sellerOrderId = await insertSellerOrder(tx, {
        orderId: order.id,
        sellerId: part.sellerId,
        shopName: part.shop.name,
        subtotalMinor: subtotalOf(part),
        shippingMinor: part.rate?.feeMinor ?? 0,
      });
      const items = part.items.map(({ productId, name, locale: nameLocale, price, quantity }) => ({
        sellerOrderId,
        productId,
        name,
        locale: nameLocale,
        priceMinor: price.amount,
        quantity,
      }));
      const sold = items.map(({ productId, quantity }) => ({
        sellerOrderId,
        productId,
        change: -quantity,
      }));
      // eslint-disable-next-line no-await-in-loop -- as above
      await insertItems(tx, items);
      // eslint-disable-next-line no-await-in-loop -- as above
      await this.products.changeStock(sold);
      // eslint-disable-next-line no-await-in-loop -- as above
      await insertMovements(tx, sold);
    }
    return order.id;
  }
}

const subtotalOf = ({ items }: Pick<Part, 'items'>): number =>
  sum(items.map(({ total }) => total.amount));

/** By chance, so that it does not tell how much a store sells. */
function newNumber(): string {
  const signs = Array.from({ length: 8 }, () => NUMBER_SIGNS[randomInt(NUMBER_SIGNS.length)]);
  return `${signs.slice(0, 4).join('')}-${signs.slice(4).join('')}`;
}

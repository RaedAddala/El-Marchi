import {
  CART_PROBLEM_CODES,
  MAX_CART_LINES,
  MAX_LINE_QUANTITY,
  type AddToCart,
  type Cart,
  type CartLine,
} from '@el-marchi/contracts';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import * as z from 'zod';
import type { CurrentUser } from '../../platform/auth/current-user.js';
import type { SessionCookie } from '../../platform/auth/session-cookie.js';
import { hashToken, newToken } from '../../platform/auth/tokens.js';
import { InjectConfig, type Config } from '../../platform/config/config.js';
import { Db } from '../../platform/db/db.js';
import { ProblemException } from '../../platform/http/problem.js';
import { defineJob } from '../../platform/jobs/job.js';
import { Jobs } from '../../platform/jobs/jobs.service.js';
import { ProductsService, type Offer } from '../catalog/index.js';
import {
  deleteCart,
  deleteExpiredCarts,
  deleteLines,
  holdCart,
  insertCart,
  putLines,
  selectLinesOf,
  type CartLineRow,
  type CartOwner,
} from './cart.queries.js';

const cleanup = defineJob('cart_cleanup', z.object({}));

const GUEST_CART_MS = 30 * 24 * 60 * 60_000;

export interface Shopper {
  readonly user: CurrentUser | undefined;
  readonly cookie: SessionCookie;
  readonly locale: string;
}

const refused = (code: string, params?: { available: number }): ProblemException =>
  new ProblemException(409, code, params && { params });

@Injectable()
export class CartService implements OnModuleInit {
  constructor(
    private readonly db: Db,
    private readonly products: ProductsService,
    private readonly jobs: Jobs,
    @InjectConfig() private readonly config: Config,
  ) {}

  onModuleInit(): void {
    const run = () => deleteExpiredCarts(this.db.tx, new Date());
    this.jobs.handle(cleanup, run, { cron: '41 3 * * *' });
  }

  async read({ user, cookie, locale }: Shopper): Promise<Cart> {
    const owner = ownerOf(user, cookie);
    return this.show(owner, locale, user !== undefined && cookie.read() !== undefined);
  }

  async linesOf(userId: string): Promise<CartLineRow[]> {
    return selectLinesOf(this.db.tx, { userId });
  }

  /** The same, and until the transaction ends nobody else orders or changes them. */
  async holdLinesOf(userId: string): Promise<CartLineRow[]> {
    await holdCart(this.db.tx, { userId }, null);
    return this.linesOf(userId);
  }

  async empty(userId: string): Promise<void> {
    await deleteLines(this.db.tx, { userId });
  }

  /** What is there already adds up. */
  async add(shopper: Shopper, { productId, quantity }: AddToCart): Promise<Cart> {
    return this.change(shopper, productId, (before) => before + quantity);
  }

  async set(shopper: Shopper, productId: string, quantity: number): Promise<Cart> {
    return this.change(shopper, productId, () => quantity);
  }

  async remove(shopper: Shopper, productId?: string): Promise<Cart> {
    const owner = ownerOf(shopper.user, shopper.cookie);
    if (owner) await deleteLines(this.db.tx, owner, productId);
    return this.read(shopper);
  }

  /**
   * What was gathered before signing in goes to the account, once: the guest's cart is gone with
   * it, so nothing comes back that was taken out since.
   */
  async merge(user: CurrentUser, cookie: SessionCookie, locale: string): Promise<Cart> {
    const own = { userId: user.id };
    const guest = ownerOf(undefined, cookie);
    if (guest) {
      await this.db.transaction(async () => {
        const guestCart = await holdCart(this.db.tx, guest, guestCartEnds());
        if (guestCart === undefined) return;
        const gathered = await selectLinesOf(this.db.tx, guest);
        const { cart } = await this.hold(user, cookie);
        const before = new Map(
          (await selectLinesOf(this.db.tx, own)).map((line) => [line.productId, line.quantity]),
        );
        const offers = await this.products.offers(idsOf(gathered), locale);
        const merged = gathered.map((line) => {
          const wanted = (before.get(line.productId) ?? 0) + line.quantity;
          return { ...line, quantity: Math.min(wanted, mostOf(offers.get(line.productId))) };
        });
        const isKnown = ({ productId }: CartLineRow): boolean => before.has(productId);
        const room = Math.max(0, MAX_CART_LINES - before.size);
        const added = merged.filter((line) => !isKnown(line)).slice(0, room);
        await putLines(this.db.tx, cart, [...merged.filter(isKnown), ...added]);
        await deleteCart(this.db.tx, guestCart);
      });
      cookie.clear();
    }
    return this.show(own, locale, false);
  }

  private async change(
    { user, cookie, locale }: Shopper,
    productId: string,
    quantityAfter: (before: number) => number,
  ): Promise<Cart> {
    const offer = (await this.products.offers([productId], locale)).get(productId);
    if (!offer?.isAvailable) throw refused(CART_PROBLEM_CODES.notOnSale);

    const { owner, token } = await this.db.transaction(async () => {
      const held = await this.hold(user, cookie);
      const lines = await selectLinesOf(this.db.tx, held.owner);
      const before = lines.find((line) => line.productId === productId);
      if (!before && lines.length >= MAX_CART_LINES) throw refused(CART_PROBLEM_CODES.cartFull);
      const quantity = quantityAfter(before?.quantity ?? 0);
      const available = mostOf(offer);
      if (quantity > available) throw refused(CART_PROBLEM_CODES.notEnoughStock, { available });
      const seenPriceMinor = offer.product.price.amount;
      await putLines(this.db.tx, held.cart, [{ productId, quantity, seenPriceMinor }]);
      return held;
    });
    if (token) cookie.write(token, guestCartEnds());
    return this.show(owner, locale, user !== undefined && cookie.read() !== undefined);
  }

  /** The cart, or a new one. `token` is what a guest is to keep. */
  private async hold(
    user: CurrentUser | undefined,
    cookie: SessionCookie,
  ): Promise<{ cart: string; owner: CartOwner; token?: string | undefined }> {
    const known = ownerOf(user, cookie);
    const cart = known && (await holdCart(this.db.tx, known, user ? null : guestCartEnds()));
    if (known && cart !== undefined)
      return { cart, owner: known, token: user ? undefined : cookie.read() };
    if (user) {
      const owner = { userId: user.id };
      return { cart: await insertCart(this.db.tx, owner, null), owner };
    }
    // A token that leads nowhere is not taken up: somebody else may have put it there.
    const token = newToken();
    const owner = { tokenHash: hashToken(token) };
    return { cart: await insertCart(this.db.tx, owner, guestCartEnds()), owner, token };
  }

  private async show(
    owner: CartOwner | undefined,
    locale: string,
    hasGuestCart: boolean,
  ): Promise<Cart> {
    const rows = owner ? await selectLinesOf(this.db.tx, owner) : [];
    const offers = await this.products.offers(idsOf(rows), locale);
    const { currency } = this.config.store;
    const lines = rows.flatMap(({ productId, quantity, seenPriceMinor }): CartLine[] => {
      const offer = offers.get(productId);
      if (!offer) return [];
      const { amount } = offer.product.price;
      const hasChanged = seenPriceMinor !== amount;
      const previousPrice = hasChanged ? { amount: seenPriceMinor, currency } : null;
      return [
        { ...offer, quantity, previousPrice, total: { amount: amount * quantity, currency } },
      ];
    });
    const counted = lines.filter(({ isAvailable }) => isAvailable);
    return {
      lines,
      count: counted.reduce((sum, { quantity }) => sum + quantity, 0),
      total: { amount: counted.reduce((sum, { total }) => sum + total.amount, 0), currency },
      hasGuestCart,
    };
  }
}

const guestCartEnds = (): Date => new Date(Date.now() + GUEST_CART_MS);

const idsOf = (lines: readonly CartLineRow[]): string[] => lines.map(({ productId }) => productId);

/** At least one: a line that is sold out stays, and says so. */
const mostOf = (offer: Offer | undefined): number =>
  Math.max(1, Math.min(offer?.product.stock ?? 1, MAX_LINE_QUANTITY));

function ownerOf(user: CurrentUser | undefined, cookie: SessionCookie): CartOwner | undefined {
  if (user) return { userId: user.id };
  const token = cookie.read();
  return token === undefined ? undefined : { tokenHash: hashToken(token) };
}

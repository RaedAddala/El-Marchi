import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { type CartLine, MAX_LINE_QUANTITY } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { CartStore } from '../../core/cart';
import { Head } from '../../core/head';
import { Formats } from '../../core/i18n/formats';
import { Language } from '../../core/i18n/language';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { Picture } from '../../ui/picture';
import { plateFor } from '../../ui/plates';
import { Price } from '../../ui/price';
import { Skeleton } from '../../ui/skeleton';
import { StateMessage } from '../../ui/state-message';

@Component({
  selector: 'app-cart-page',
  imports: [Button, Icon, Picture, Price, RouterLink, Skeleton, StateMessage, TranslocoPipe],
  templateUrl: './cart-page.html',
})
export class CartPage {
  protected readonly cart = inject(CartStore);
  protected readonly language = inject(Language);
  protected readonly formats = inject(Formats);
  protected readonly plateFor = plateFor;

  /** Each sends its own parcel. */
  protected readonly shops = computed(() => {
    const shops = new Map<string, { slug: string; name: string; lines: CartLine[] }>();
    for (const line of this.cart.lines() ?? []) {
      const { seller } = line.product;
      const shop = shops.get(seller.slug) ?? { ...seller, lines: [] };
      shop.lines.push(line);
      shops.set(seller.slug, shop);
    }
    return [...shops.values()];
  });

  constructor() {
    inject(Head).setTitle('cart.title', { isPublic: false });
  }

  protected most(stock: number): number {
    return Math.min(stock, MAX_LINE_QUANTITY);
  }
}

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
import { Thumb } from '../../ui/thumb';
import { Price } from '../../core/price';
import { StateMessage } from '../../ui/state-message';

@Component({
  selector: 'app-cart-page',
  imports: [Button, Icon, Price, RouterLink, StateMessage, Thumb, TranslocoPipe],
  templateUrl: './cart-page.html',
})
export default class CartPage {
  protected readonly cart = inject(CartStore);
  protected readonly language = inject(Language);
  protected readonly formats = inject(Formats);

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

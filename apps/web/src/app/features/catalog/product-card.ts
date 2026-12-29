import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ProductSummary } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { CartStore } from '../../core/cart';
import { Language } from '../../core/i18n/language';
import { Button } from '../../ui/button';
import { Thumb } from '../../ui/thumb';
import { Price } from '../../core/price';

@Component({
  selector: 'app-product-card',
  imports: [Button, Price, RouterLink, Thumb, TranslocoPipe],
  host: { class: 'block' },
  template: `
    <article>
      <a [routerLink]="link()" class="group flex flex-col">
        <app-thumb
          [plate]="product().id"
          [image]="product().image"
          sizes="(min-width: 70rem) 16rem, (min-width: 40rem) 30vw, 45vw"
          [priority]="priority()"
          class="aspect-square p-[5%]"
        />
        <h3
          class="pt-3.5 font-sans leading-snug [word-spacing:normal] group-hover:underline group-hover:underline-offset-4"
        >
          <!-- Letters in their own direction, the line in the page's. -->
          <bdi [attr.lang]="product().locale">{{ product().name }}</bdi>
        </h3>
        <span class="text-sm text-quiet">{{ product().seller.name }}</span>
        <span class="flex flex-wrap items-baseline gap-x-2 pt-1.5">
          <app-price [value]="product().price" class="text-lg" />
          @if (!product().inStock) {
            <span class="text-sm text-danger">{{ 'product.soldOut' | transloco }}</span>
          }
        </span>
      </a>
      @if (product().inStock) {
        <button
          appButton="secondary"
          type="button"
          class="mt-3 w-full"
          [attr.aria-label]="'cart.addNamed' | transloco: { name: product().name }"
          (click)="cart.add(product())"
        >
          {{ 'cart.add' | transloco }}
        </button>
      }
    </article>
  `,
})
export class ProductCard {
  readonly product = input.required<ProductSummary>();
  readonly priority = input(false);
  protected readonly cart = inject(CartStore);
  private readonly language = inject(Language);
  protected readonly link = computed(() => [
    '/',
    this.language.code(),
    'products',
    this.product().slug,
  ]);
}

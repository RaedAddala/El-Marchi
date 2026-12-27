import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ProductSummary } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { CartStore } from '../../core/cart';
import { Formats } from '../../core/i18n/formats';
import { Language } from '../../core/i18n/language';
import { Button } from '../../ui/button';
import { Picture } from '../../ui/picture';
import { plateFor } from '../../ui/plates';
import { Price } from '../../ui/price';

@Component({
  selector: 'app-product-card',
  imports: [Button, Picture, Price, RouterLink, TranslocoPipe],
  host: { class: 'block' },
  template: `
    <article>
      <a [routerLink]="link()" class="group flex flex-col">
        <div class="aspect-square rounded-control p-[5%]" [class]="plate()">
          @if (product().image; as image) {
            <app-picture
              [source]="image"
              alt=""
              sizes="(min-width: 70rem) 16rem, (min-width: 40rem) 30vw, 45vw"
              [priority]="priority()"
              class="on-plate size-full"
            />
          }
        </div>
        <h3
          class="pt-3.5 font-sans leading-snug [word-spacing:normal] group-hover:underline group-hover:underline-offset-4"
        >
          <!-- Its own direction for the letters, the page's for where the line begins. -->
          <bdi [attr.lang]="product().locale">{{ product().name }}</bdi>
        </h3>
        <span class="text-sm text-quiet">{{ product().seller.name }}</span>
        <span class="flex flex-wrap items-baseline gap-x-2 pt-1.5">
          <app-price [value]="product().price" [locale]="formats.tag()" class="text-lg" />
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
  protected readonly formats = inject(Formats);
  private readonly language = inject(Language);
  protected readonly plate = computed(() => plateFor(this.product().id));
  protected readonly link = computed(() => [
    '/',
    this.language.code(),
    'products',
    this.product().slug,
  ]);
}

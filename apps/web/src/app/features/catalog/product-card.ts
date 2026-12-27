import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ProductSummary } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { Formats } from '../../core/i18n/formats';
import { Language } from '../../core/i18n/language';
import { Picture } from '../../ui/picture';
import { Price } from '../../ui/price';
import { plateFor } from './plates';

@Component({
  selector: 'app-product-card',
  imports: [Picture, Price, RouterLink, TranslocoPipe],
  host: { class: 'block' },
  template: `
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
      <span
        class="pt-3.5 leading-snug font-medium group-hover:underline group-hover:underline-offset-4"
      >
        <!-- Its own direction for the letters, the page's for where the line begins. -->
        <bdi [attr.lang]="product().locale">{{ product().name }}</bdi>
      </span>
      <span class="text-sm text-quiet">{{ product().seller.name }}</span>
      <span class="flex flex-wrap items-baseline gap-x-2 pt-1.5">
        <app-price [value]="product().price" [locale]="formats.tag()" class="text-[1.0625rem]" />
        @if (!product().inStock) {
          <span class="text-sm text-danger">{{ 'product.soldOut' | transloco }}</span>
        }
      </span>
    </a>
  `,
})
export class ProductCard {
  readonly product = input.required<ProductSummary>();
  readonly priority = input(false);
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

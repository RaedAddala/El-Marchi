import { Component, input } from '@angular/core';
import type { ProductSummary } from '@el-marchi/contracts';
import { Skeleton } from '../../ui/skeleton';
import { ProductCard } from './product-card';

@Component({
  selector: 'app-product-grid',
  imports: [ProductCard, Skeleton],
  template: `
    <ul class="grid grid-cols-2 gap-x-3 gap-y-10 sm:grid-cols-3 lg:grid-cols-4 lg:gap-x-6">
      @if (products(); as shown) {
        @for (product of shown; track product.id) {
          <li><app-product-card [product]="product" [priority]="priority() && $index < 4" /></li>
        }
      } @else {
        @for (place of places; track place) {
          <li>
            <app-skeleton class="aspect-square" />
            <app-skeleton class="mt-3.5 h-5 w-3/4" />
            <app-skeleton class="mt-2 h-4 w-1/2" />
          </li>
        }
      }
    </ul>
  `,
})
export class ProductGrid {
  readonly products = input.required<readonly ProductSummary[] | undefined>();
  readonly priority = input(false);
  protected readonly places = Array.from({ length: 8 }, (_, index) => index);
}

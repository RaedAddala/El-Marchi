import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { managedProductSchema, pageSchema, PRODUCT_STATUSES } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiResource } from '../../core/api/api';
import { Formats } from '../../core/i18n/formats';
import { Session } from '../../core/session';
import { Button } from '../../ui/button';
import { Thumb } from '../../ui/thumb';
import { Price } from '../../core/price';
import { pageNumber } from '../../ui/pagination';
import { Filter, Filters } from './filters';
import { ListFrame } from '../../core/list-frame';
import { StateBadge } from '../../core/state-badge';

export const LOW_STOCK = 5;

@Component({
  selector: 'app-products-page',
  imports: [
    Button,
    Filter,
    Filters,
    ListFrame,
    Price,
    RouterLink,
    StateBadge,
    Thumb,
    TranslocoPipe,
  ],
  template: `
    <div class="flex flex-wrap items-center justify-between gap-3 pb-6">
      <h1 class="text-section">{{ 'manage.pages.products' | transloco }}</h1>
      <a appButton routerLink="new">{{ 'manage.products.add' | transloco }}</a>
    </div>
    <app-filters>
      <app-filter name="q" [label]="'manage.products.name' | transloco" [value]="q()" />
      <app-filter
        name="status"
        [label]="'manage.state' | transloco"
        [choices]="STATUSES"
        texts="manage.productStates"
        [value]="status()"
      />
      <label>
        <span class="block pb-1 text-sm font-medium">{{
          'manage.products.stock' | transloco
        }}</span>
        <select name="maxStock" class="control">
          <option value="">{{ 'manage.any' | transloco }}</option>
          <option [value]="LOW_STOCK" [selected]="isLow()">
            {{ 'manage.products.low' | transloco: { count: LOW_STOCK } }}
          </option>
        </select>
      </label>
    </app-filters>
    <app-list-frame [list]="products" [label]="'manage.pages.products' | transloco">
      <table>
        <thead>
          <tr>
            <th scope="col">{{ 'manage.products.name' | transloco }}</th>
            @if (session.isStaff()) {
              <th scope="col">{{ 'manage.shop' | transloco }}</th>
            }
            <th scope="col">{{ 'manage.products.price' | transloco }}</th>
            <th scope="col">{{ 'manage.products.stock' | transloco }}</th>
            <th scope="col">{{ 'manage.state' | transloco }}</th>
          </tr>
        </thead>
        <tbody>
          @for (product of products.value()?.items; track product.id) {
            <tr class="hover:bg-tint/40">
              <td>
                <a [routerLink]="[product.id]" class="flex min-w-56 items-center gap-3 font-medium">
                  <app-thumb
                    [plate]="product.id"
                    [image]="product.image"
                    sizes="2.75rem"
                    class="size-11 shrink-0 p-0.5"
                  />
                  <bdi class="hover:underline">{{ product.name }}</bdi>
                </a>
              </td>
              @if (session.isStaff()) {
                <td>
                  <bdi>{{ product.seller.name }}</bdi>
                </td>
              }
              <td class="whitespace-nowrap">
                <app-price [value]="product.price" />
              </td>
              <td [class.text-danger]="product.stock === 0">{{ formats.number(product.stock) }}</td>
              <td class="whitespace-nowrap">
                <app-state-badge texts="manage.productStates" [value]="product.status" />
              </td>
            </tr>
          }
        </tbody>
      </table>
    </app-list-frame>
  `,
})
export default class ProductsPage {
  readonly q = input<string>();
  readonly status = input<string>();
  readonly maxStock = input<string>();
  readonly page = input<string>();
  protected readonly LOW_STOCK = LOW_STOCK;
  protected readonly STATUSES = PRODUCT_STATUSES;
  protected readonly formats = inject(Formats);
  protected readonly session = inject(Session);

  protected readonly isLow = computed(() => this.maxStock() === String(LOW_STOCK));
  private readonly known = computed(() => PRODUCT_STATUSES.find((one) => one === this.status()));
  protected readonly products = apiResource(pageSchema(managedProductSchema), () => ({
    path: '/products/managed',
    query: {
      q: this.q(),
      status: this.known(),
      page: pageNumber(this.page()),
      ...(this.isLow() && { maxStock: LOW_STOCK }),
    },
  }));
}

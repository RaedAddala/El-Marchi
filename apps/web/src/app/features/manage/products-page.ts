import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { managedProductSchema, pageSchema, PRODUCT_STATUSES } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiResource } from '../../core/api/api';
import { Formats } from '../../core/i18n/formats';
import { Session } from '../../core/session';
import { Button } from '../../ui/button';
import { Picture } from '../../ui/picture';
import { plateFor } from '../../ui/plates';
import { Price } from '../../ui/price';
import { Filters, pageNumber } from './filters';
import { ListFrame } from './list-frame';
import { StateBadge } from './state-badge';

export const LOW_STOCK = 5;

@Component({
  selector: 'app-products-page',
  imports: [Button, Filters, ListFrame, Picture, Price, RouterLink, StateBadge, TranslocoPipe],
  template: `
    <div class="flex flex-wrap items-center justify-between gap-3 pb-6">
      <h1 class="text-section">{{ 'manage.pages.products' | transloco }}</h1>
      <a appButton routerLink="new">{{ 'manage.products.add' | transloco }}</a>
    </div>
    <form appFilters>
      <label>
        <span class="block pb-1 text-sm font-medium">{{ 'manage.products.name' | transloco }}</span>
        <input type="search" name="q" [value]="q() ?? ''" class="control" />
      </label>
      <label>
        <span class="block pb-1 text-sm font-medium">{{ 'manage.state' | transloco }}</span>
        <select name="status" class="control">
          <option value="">{{ 'manage.any' | transloco }}</option>
          @for (one of STATUSES; track one) {
            <option [value]="one" [selected]="one === status()">
              {{ 'manage.productStates.' + one | transloco }}
            </option>
          }
        </select>
      </label>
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
      <button appButton="secondary" type="submit">{{ 'manage.filter' | transloco }}</button>
    </form>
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
                  <span
                    class="size-11 shrink-0 rounded-control p-0.5"
                    [class]="plateFor(product.id)"
                  >
                    @if (product.image; as image) {
                      <app-picture
                        [source]="image"
                        alt=""
                        sizes="2.75rem"
                        class="on-plate size-full"
                      />
                    }
                  </span>
                  <bdi class="hover:underline">{{ product.name }}</bdi>
                </a>
              </td>
              @if (session.isStaff()) {
                <td>
                  <bdi>{{ product.seller.name }}</bdi>
                </td>
              }
              <td class="whitespace-nowrap">
                <app-price [value]="product.price" [locale]="formats.tag()" />
              </td>
              <td [class.text-danger]="product.stock === 0">{{ formats.number(product.stock) }}</td>
              <td class="whitespace-nowrap">
                <app-state-badge of="productStates" [value]="product.status" />
              </td>
            </tr>
          }
        </tbody>
      </table>
    </app-list-frame>
  `,
})
export class ProductsPage {
  readonly q = input<string>();
  readonly status = input<string>();
  readonly maxStock = input<string>();
  readonly page = input<string>();
  protected readonly LOW_STOCK = LOW_STOCK;
  protected readonly STATUSES = PRODUCT_STATUSES;
  protected readonly plateFor = plateFor;
  protected readonly formats = inject(Formats);
  protected readonly session = inject(Session);

  protected readonly isLow = computed(() => this.maxStock() === String(LOW_STOCK));
  private readonly known = computed(() => PRODUCT_STATUSES.find((one) => one === this.status()));
  protected readonly products = apiResource(
    pageSchema(managedProductSchema),
    () => ({
      path: '/products/managed',
      query: {
        q: this.q(),
        status: this.known(),
        page: pageNumber(this.page()),
        ...(this.isLow() && { maxStock: LOW_STOCK, sort: 'stock', order: 'asc' }),
      },
    }),
    { sameWhile: () => true },
  );
}

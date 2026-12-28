import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { managedSellerSchema, pageSchema, SELLER_STATUSES } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiResource } from '../../core/api/api';
import { Button } from '../../ui/button';
import { Filters, pageNumber } from './filters';
import { ListFrame } from './list-frame';
import { StateBadge } from './state-badge';

@Component({
  selector: 'app-shops-page',
  imports: [Button, Filters, ListFrame, RouterLink, StateBadge, TranslocoPipe],
  template: `
    <div class="flex flex-wrap items-center justify-between gap-3 pb-6">
      <h1 class="text-section">{{ 'manage.pages.shops' | transloco }}</h1>
      <a appButton routerLink="new">{{ 'manage.shops.add' | transloco }}</a>
    </div>
    <form appFilters>
      <label>
        <span class="block pb-1 text-sm font-medium">{{ 'manage.shops.name' | transloco }}</span>
        <input type="search" name="q" [value]="q() ?? ''" class="control" />
      </label>
      <label>
        <span class="block pb-1 text-sm font-medium">{{ 'manage.state' | transloco }}</span>
        <select name="status" class="control">
          <option value="">{{ 'manage.any' | transloco }}</option>
          @for (one of STATUSES; track one) {
            <option [value]="one" [selected]="one === status()">
              {{ 'manage.accountStates.' + one | transloco }}
            </option>
          }
        </select>
      </label>
      <button appButton="secondary" type="submit">{{ 'manage.filter' | transloco }}</button>
    </form>
    <app-list-frame [list]="shops" [label]="'manage.pages.shops' | transloco">
      <table>
        <thead>
          <tr>
            <th scope="col">{{ 'manage.shops.name' | transloco }}</th>
            <th scope="col">{{ 'manage.shops.owner' | transloco }}</th>
            <th scope="col">{{ 'manage.state' | transloco }}</th>
          </tr>
        </thead>
        <tbody>
          @for (shop of shops.value()?.items; track shop.id) {
            <tr class="hover:bg-tint/40">
              <th scope="row" class="text-base!">
                <a [routerLink]="[shop.id]" class="font-semibold text-action hover:underline"
                  ><bdi>{{ shop.name }}</bdi></a
                >
              </th>
              <td>
                <span class="block"
                  ><bdi>{{ shop.owner.name }}</bdi></span
                >
                <bdi class="text-sm text-quiet">{{ shop.owner.email }}</bdi>
              </td>
              <td><app-state-badge of="accountStates" [value]="shop.status" /></td>
            </tr>
          }
        </tbody>
      </table>
    </app-list-frame>
  `,
})
export class ShopsPage {
  readonly q = input<string>();
  readonly status = input<string>();
  readonly page = input<string>();
  protected readonly STATUSES = SELLER_STATUSES;
  private readonly known = computed(() => SELLER_STATUSES.find((one) => one === this.status()));
  protected readonly shops = apiResource(
    pageSchema(managedSellerSchema),
    () => ({
      path: '/sellers/managed',
      query: { q: this.q(), status: this.known(), page: pageNumber(this.page()) },
    }),
    { sameWhile: () => true },
  );
}

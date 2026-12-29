import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { managedSellerSchema, pageSchema, SELLER_STATUSES } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiResource } from '../../core/api/api';
import { Button } from '../../ui/button';
import { pageNumber } from '../../ui/pagination';
import { Filter, Filters } from './filters';
import { ListFrame } from '../../core/list-frame';
import { StateBadge } from '../../core/state-badge';

@Component({
  selector: 'app-shops-page',
  imports: [Button, Filter, Filters, ListFrame, RouterLink, StateBadge, TranslocoPipe],
  template: `
    <div class="flex flex-wrap items-center justify-between gap-3 pb-6">
      <h1 class="text-section">{{ 'manage.pages.shops' | transloco }}</h1>
      <a appButton routerLink="new">{{ 'manage.shops.add' | transloco }}</a>
    </div>
    <app-filters>
      <app-filter name="q" [label]="'fields.name' | transloco" [value]="q()" />
      <app-filter
        name="status"
        [label]="'manage.state' | transloco"
        [choices]="STATUSES"
        texts="manage.accountStates"
        [value]="status()"
      />
    </app-filters>
    <app-list-frame [list]="shops" [label]="'manage.pages.shops' | transloco">
      <table>
        <thead>
          <tr>
            <th scope="col">{{ 'fields.name' | transloco }}</th>
            <th scope="col">{{ 'manage.shops.owner' | transloco }}</th>
            <th scope="col">{{ 'manage.state' | transloco }}</th>
          </tr>
        </thead>
        <tbody>
          @for (shop of shops.value()?.items; track shop.id) {
            <tr class="hover:bg-tint/40">
              <th scope="row">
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
              <td><app-state-badge texts="manage.accountStates" [value]="shop.status" /></td>
            </tr>
          }
        </tbody>
      </table>
    </app-list-frame>
  `,
})
export default class ShopsPage {
  readonly q = input<string>();
  readonly status = input<string>();
  readonly page = input<string>();
  protected readonly STATUSES = SELLER_STATUSES;
  private readonly known = computed(() => SELLER_STATUSES.find((one) => one === this.status()));
  protected readonly shops = apiResource(pageSchema(managedSellerSchema), () => ({
    path: '/sellers/managed',
    query: { q: this.q(), status: this.known(), page: pageNumber(this.page()) },
  }));
}

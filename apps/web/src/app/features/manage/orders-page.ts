import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { pageSchema, SELLER_ORDER_STATES, sellerOrderSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiResource } from '../../core/api/api';
import { Formats } from '../../core/i18n/formats';
import { Session } from '../../core/session';
import { Button } from '../../ui/button';
import { Price } from '../../ui/price';
import { Filters, pageNumber } from './filters';
import { ListFrame } from './list-frame';
import { StateBadge, stateOf } from './state-badge';

@Component({
  selector: 'app-orders-page',
  imports: [Button, Filters, ListFrame, Price, RouterLink, StateBadge, TranslocoPipe],
  template: `
    <h1 class="pb-6 text-section">{{ 'manage.pages.orders' | transloco }}</h1>
    <form appFilters>
      <label>
        <span class="block pb-1 text-sm font-medium">{{ 'manage.orders.number' | transloco }}</span>
        <input type="search" name="q" dir="ltr" [value]="q() ?? ''" class="control" />
      </label>
      <label>
        <span class="block pb-1 text-sm font-medium">{{ 'manage.state' | transloco }}</span>
        <select name="state" class="control">
          <option value="">{{ 'manage.any' | transloco }}</option>
          @for (one of STATES; track one) {
            <option [value]="one" [selected]="one === state()">
              {{ 'manage.states.' + one | transloco: { count: 1 } }}
            </option>
          }
        </select>
      </label>
      <button appButton="secondary" type="submit">{{ 'manage.filter' | transloco }}</button>
    </form>
    <app-list-frame [list]="orders" [label]="'manage.pages.orders' | transloco">
      <table>
        <thead>
          <tr>
            <th scope="col">{{ 'manage.orders.number' | transloco }}</th>
            <th scope="col">{{ 'manage.orders.placed' | transloco }}</th>
            @if (session.isStaff()) {
              <th scope="col">{{ 'manage.shop' | transloco }}</th>
            }
            <th scope="col">{{ 'manage.orders.total' | transloco }}</th>
            <th scope="col">{{ 'manage.orders.payment' | transloco }}</th>
            <th scope="col">{{ 'manage.state' | transloco }}</th>
          </tr>
        </thead>
        <tbody>
          @for (order of orders.value()?.items; track order.id) {
            <tr class="hover:bg-tint/40">
              <th scope="row" class="text-base! whitespace-nowrap">
                <a [routerLink]="[order.id]" class="font-semibold text-action hover:underline"
                  ><bdi dir="ltr">{{ order.number }}</bdi></a
                >
              </th>
              <td class="whitespace-nowrap">
                <time [dateTime]="order.createdAt">{{ formats.dateTime(order.createdAt) }}</time>
              </td>
              @if (session.isStaff()) {
                <td>
                  <bdi>{{ order.shop.name }}</bdi>
                </td>
              }
              <td class="whitespace-nowrap">
                <app-price [value]="order.total" [locale]="formats.tag()" />
              </td>
              <td class="whitespace-nowrap">
                {{ 'manage.payment.' + order.paymentStatus | transloco }}
              </td>
              <td class="whitespace-nowrap">
                <app-state-badge of="states" [value]="stateOf(order)" />
              </td>
            </tr>
          }
        </tbody>
      </table>
    </app-list-frame>
  `,
})
export class OrdersPage {
  readonly q = input<string>();
  readonly state = input<string>();
  readonly page = input<string>();
  protected readonly stateOf = stateOf;
  protected readonly STATES = SELLER_ORDER_STATES;
  protected readonly formats = inject(Formats);
  protected readonly session = inject(Session);

  private readonly known = computed(() => SELLER_ORDER_STATES.find((one) => one === this.state()));
  protected readonly orders = apiResource(
    pageSchema(sellerOrderSchema),
    () => ({
      path: '/seller-orders',
      query: { q: this.q(), state: this.known(), page: pageNumber(this.page()) },
    }),
    { sameWhile: () => true },
  );
}

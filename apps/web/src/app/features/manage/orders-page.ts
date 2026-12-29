import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { pageSchema, SELLER_ORDER_STATES, sellerOrderSummarySchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiResource } from '../../core/api/api';
import { Session } from '../../core/session';
import { Price } from '../../core/price';
import { pageNumber } from '../../ui/pagination';
import { Filter, Filters } from './filters';
import { ListFrame } from '../../core/list-frame';
import { StateBadge } from '../../core/state-badge';
import { Moment } from '../../core/moment';

@Component({
  selector: 'app-orders-page',
  imports: [Filter, Filters, ListFrame, Moment, Price, RouterLink, StateBadge, TranslocoPipe],
  template: `
    <h1 class="pb-6 text-section">{{ 'manage.pages.orders' | transloco }}</h1>
    <app-filters>
      <app-filter name="q" [label]="'manage.orders.number' | transloco" dir="ltr" [value]="q()" />
      <app-filter
        name="state"
        [label]="'manage.state' | transloco"
        [choices]="STATES"
        texts="manage.states"
        [value]="state()"
      />
    </app-filters>
    <app-list-frame [list]="orders" [label]="'manage.pages.orders' | transloco">
      <table>
        <thead>
          <tr>
            <th scope="col">{{ 'manage.orders.number' | transloco }}</th>
            <th scope="col">{{ 'manage.orders.placed' | transloco }}</th>
            @if (session.isStaff()) {
              <th scope="col">{{ 'manage.shop' | transloco }}</th>
            }
            <th scope="col">{{ 'cart.total' | transloco }}</th>
            <th scope="col">{{ 'order.payment' | transloco }}</th>
            <th scope="col">{{ 'manage.state' | transloco }}</th>
          </tr>
        </thead>
        <tbody>
          @for (order of orders.value()?.items; track order.id) {
            <tr class="hover:bg-tint/40">
              <th scope="row" class="whitespace-nowrap">
                <a [routerLink]="[order.id]" class="font-semibold text-action hover:underline"
                  ><bdi dir="ltr">{{ order.number }}</bdi></a
                >
              </th>
              <td class="whitespace-nowrap">
                <app-moment [at]="order.createdAt" />
              </td>
              @if (session.isStaff()) {
                <td>
                  <bdi>{{ order.shop.name }}</bdi>
                </td>
              }
              <td class="whitespace-nowrap">
                <app-price [value]="order.total" />
              </td>
              <td class="whitespace-nowrap">
                {{ 'manage.payment.' + order.paymentStatus | transloco }}
              </td>
              <td class="whitespace-nowrap">
                <app-state-badge texts="manage.states" [value]="order.state" />
              </td>
            </tr>
          }
        </tbody>
      </table>
    </app-list-frame>
  `,
})
export default class OrdersPage {
  readonly q = input<string>();
  readonly state = input<string>();
  readonly page = input<string>();
  protected readonly STATES = SELLER_ORDER_STATES;
  protected readonly session = inject(Session);

  private readonly known = computed(() => SELLER_ORDER_STATES.find((one) => one === this.state()));
  protected readonly orders = apiResource(pageSchema(sellerOrderSummarySchema), () => ({
    path: '/seller-orders',
    query: { q: this.q(), state: this.known(), page: pageNumber(this.page()) },
  }));
}

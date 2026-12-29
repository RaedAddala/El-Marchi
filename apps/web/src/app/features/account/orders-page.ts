import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { orderSummarySchema, pageSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiResource } from '../../core/api/api';
import { Formats } from '../../core/i18n/formats';
import { Language } from '../../core/i18n/language';
import { Button } from '../../ui/button';
import { Notice } from '../../ui/notice';
import { pageNumber, Pagination } from '../../ui/pagination';
import { Thumb } from '../../ui/thumb';
import { Price } from '../../core/price';
import { StateMessage } from '../../ui/state-message';
import { StateBadge } from '../../core/state-badge';
import { Moment } from '../../core/moment';

const PAGE_SIZE = 10;

@Component({
  selector: 'app-orders-page',
  imports: [
    Button,
    Moment,
    Notice,
    Pagination,
    Price,
    RouterLink,
    StateBadge,
    StateMessage,
    Thumb,
    TranslocoPipe,
  ],
  template: `
    <h2 class="pb-4 text-part">{{ 'orders.title' | transloco }}</h2>
    @if (orders.problemText(); as text) {
      <app-notice kind="danger">{{ text }}</app-notice>
    } @else if (orders.value(); as list) {
      @if (list.total === 0) {
        <app-state-message
          [heading]="'orders.none' | transloco"
          [text]="'orders.noneText' | transloco"
        >
          <a appButton [routerLink]="language.home().concat('products')">{{
            'cart.browse' | transloco
          }}</a>
        </app-state-message>
      }
      <ul
        [attr.aria-busy]="orders.isLoading()"
        class="border-t border-line transition-opacity empty:hidden aria-busy:opacity-60"
      >
        @for (order of list.items; track order.id) {
          <li class="relative border-b border-line py-5 hover:bg-tint/40">
            <div class="flex flex-wrap items-baseline justify-between gap-x-6">
              <h3 class="text-lg">
                <a
                  [routerLink]="language.home().concat('account', 'orders', order.id)"
                  class="after:absolute after:inset-0"
                  >{{ 'order.number' | transloco }} <bdi dir="ltr">{{ order.number }}</bdi></a
                >
              </h3>
              <app-price [value]="order.total" />
            </div>
            <p class="text-sm text-quiet">
              <app-moment [at]="order.createdAt" />
            </p>
            @for (parcel of order.parcels; track parcel.id) {
              <div class="flex flex-wrap items-center gap-3 pt-3">
                <ul class="flex gap-1.5">
                  @for (item of parcel.items.slice(0, 4); track item.productId) {
                    <li>
                      <app-thumb
                        [plate]="item.productId"
                        [image]="item.image"
                        [alt]="item.name"
                        sizes="3rem"
                        class="size-12 p-1"
                      />
                    </li>
                  }
                </ul>
                <span class="grow text-sm"
                  ><bdi>{{ parcel.shop.name }}</bdi></span
                >
                <app-state-badge texts="order.status" [value]="parcel.state" />
              </div>
            }
          </li>
        }
      </ul>
      <app-pagination
        [page]="number()"
        [pageSize]="list.pageSize"
        [total]="list.total"
        [text]="formats.pagination()"
        class="block pt-8"
      />
    } @else {
      <div class="skeleton h-64"></div>
    }
  `,
})
export default class OrdersPage {
  readonly page = input<string>();
  protected readonly language = inject(Language);
  protected readonly formats = inject(Formats);
  protected readonly number = computed(() => pageNumber(this.page()));
  protected readonly orders = apiResource(pageSchema(orderSummarySchema), () => ({
    path: '/me/orders',
    query: { page: this.number(), pageSize: PAGE_SIZE },
  }));
}

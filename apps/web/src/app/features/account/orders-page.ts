import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { orderSchema, pageSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiResource } from '../../core/api/api';
import { Formats } from '../../core/i18n/formats';
import { Language } from '../../core/i18n/language';
import { Button } from '../../ui/button';
import { Notice } from '../../ui/notice';
import { Pagination } from '../../ui/pagination';
import { Picture } from '../../ui/picture';
import { plateFor } from '../../ui/plates';
import { Price } from '../../ui/price';
import { Skeleton } from '../../ui/skeleton';
import { StateMessage } from '../../ui/state-message';
import { OrderStatus } from './order-status';

const PAGE_SIZE = 10;

@Component({
  selector: 'app-orders-page',
  imports: [
    Button,
    Notice,
    OrderStatus,
    Pagination,
    Picture,
    Price,
    RouterLink,
    Skeleton,
    StateMessage,
    TranslocoPipe,
  ],
  template: `
    <h2 class="pb-4 text-part">{{ 'orders.title' | transloco }}</h2>
    @if (orders.error()) {
      <app-notice kind="danger">{{ 'problems.unknown' | transloco }}</app-notice>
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
              <app-price [value]="order.total" [locale]="formats.tag()" />
            </div>
            <p class="text-sm text-quiet">
              <time [dateTime]="order.createdAt">{{ formats.dateTime(order.createdAt) }}</time>
            </p>
            @for (parcel of order.parcels; track parcel.id) {
              <div class="flex flex-wrap items-center gap-3 pt-3">
                <ul class="flex gap-1.5">
                  @for (item of parcel.items.slice(0, 4); track item.productId) {
                    <li class="size-12 rounded-control p-1" [class]="plateFor(item.productId)">
                      @if (item.image; as image) {
                        <app-picture
                          [source]="image"
                          [alt]="item.name"
                          sizes="3rem"
                          class="on-plate size-full"
                        />
                      }
                    </li>
                  }
                </ul>
                <span class="grow text-sm"
                  ><bdi>{{ parcel.shop.name }}</bdi></span
                >
                <app-order-status [value]="parcel.status" />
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
      <app-skeleton class="h-64" />
    }
  `,
})
export class OrdersPage {
  readonly page = input<string>();
  protected readonly language = inject(Language);
  protected readonly formats = inject(Formats);
  protected readonly plateFor = plateFor;
  protected readonly number = computed(() => Math.max(1, Math.trunc(Number(this.page())) || 1));
  protected readonly orders = apiResource(
    pageSchema(orderSchema),
    () => ({ path: '/me/orders', query: { page: this.number(), pageSize: PAGE_SIZE } }),
    { sameWhile: () => true },
  );
}

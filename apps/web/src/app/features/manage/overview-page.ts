import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  managedProductSchema,
  orderCountsSchema,
  pageSchema,
  refundSchema,
  salesSchema,
  shippingTermsSchema,
} from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiResource } from '../../core/api/api';
import { problemOf } from '../../core/api/problem';
import { Formats } from '../../core/i18n/formats';
import { Language } from '../../core/i18n/language';
import { Session } from '../../core/session';
import { Link } from '../../ui/link';
import { Notice } from '../../ui/notice';
import { Skeleton } from '../../ui/skeleton';
import { daysBefore } from './days';
import { OwnShop } from './own-shop';
import { LOW_STOCK } from './products-page';
import { SalesChart } from './sales-chart';

@Component({
  selector: 'app-overview-page',
  imports: [Link, Notice, RouterLink, SalesChart, Skeleton, TranslocoPipe],
  template: `
    <h1 class="pb-6 text-section">{{ 'manage.pages.overview' | transloco }}</h1>
    @if (hasNoTerms()) {
      <app-notice kind="danger" class="mb-8">
        {{ 'manage.overview.noTerms' | transloco }}
        <a appLink [routerLink]="home().concat('delivery')">{{
          'manage.pages.delivery' | transloco
        }}</a>
      </app-notice>
    }
    @if (refunds.value()?.total; as count) {
      <app-notice class="mb-8">
        {{ 'manage.overview.refunds' | transloco: { count } }}
        <a appLink [routerLink]="home().concat('refunds')" [queryParams]="{ status: 'by_hand' }">{{
          'manage.pages.refunds' | transloco
        }}</a>
      </app-notice>
    }

    <section class="pb-12">
      <h2 class="sr-only">{{ 'manage.pages.orders' | transloco }}</h2>
      @if (counts.value(); as list) {
        <ul class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          @for (item of list.items; track item.state) {
            <li>
              <a
                [routerLink]="home().concat('orders')"
                [queryParams]="{ state: item.state }"
                class="flex h-full flex-col rounded-control border border-line bg-surface p-4 hover:border-action"
              >
                <strong
                  class="font-display text-section leading-tight font-medium"
                  [class.text-quiet]="item.count === 0"
                  >{{ formats.number(item.count) }}</strong
                >
                <span class="text-note text-quiet">{{
                  'manage.states.' + item.state | transloco: { count: item.count }
                }}</span>
              </a>
            </li>
          }
        </ul>
      } @else {
        <app-skeleton class="h-24" />
      }
    </section>

    <section class="max-w-4xl pb-12">
      <h2 class="pb-3 text-2xl">{{ 'manage.overview.sales' | transloco }}</h2>
      @if (sales.value(); as report) {
        <app-sales-chart [days]="report.days" />
      } @else {
        <app-skeleton class="h-72" />
      }
    </section>

    <section class="max-w-4xl">
      <h2 class="pb-3 text-2xl">{{ 'manage.overview.lowStock' | transloco }}</h2>
      @if (low.value(); as list) {
        <ul class="border-t border-line empty:hidden">
          @for (product of list.items; track product.id) {
            <li class="flex items-center justify-between gap-4 border-b border-line py-2">
              <a
                [routerLink]="home().concat('products', product.id)"
                class="flex min-h-11 items-center font-medium hover:underline"
                ><bdi>{{ product.name }}</bdi></a
              >
              <span class="whitespace-nowrap" [class.text-danger]="product.stock === 0">{{
                'manage.products.left' | transloco: { count: product.stock }
              }}</span>
            </li>
          }
        </ul>
        @if (list.total === 0) {
          <p class="text-quiet">{{ 'manage.overview.allStocked' | transloco }}</p>
        } @else if (list.total > list.items.length) {
          <p class="pt-4">
            <a
              appLink
              [routerLink]="home().concat('products')"
              [queryParams]="{ status: 'active', maxStock: LOW_STOCK }"
              >{{ 'manage.overview.allLow' | transloco: { count: list.total } }}</a
            >
          </p>
        }
      } @else {
        <app-skeleton class="h-40" />
      }
    </section>
  `,
})
export class OverviewPage {
  private readonly own = inject(OwnShop);
  private readonly session = inject(Session);
  private readonly language = inject(Language);
  protected readonly formats = inject(Formats);
  protected readonly LOW_STOCK = LOW_STOCK;
  protected readonly home = computed(() => this.language.home().concat('manage'));

  private readonly terms = apiResource(shippingTermsSchema, () => {
    const shop = this.own.shop();
    return shop && { path: `/sellers/${shop.id}/shipping` };
  });
  protected readonly hasNoTerms = computed(() => {
    const error = this.terms.error();
    return error !== undefined && problemOf(error).isNotFound;
  });

  protected readonly counts = apiResource(orderCountsSchema, () => ({ path: '/reports/orders' }));
  protected readonly sales = apiResource(salesSchema, () => {
    const to = this.formats.today();
    return { path: '/reports/sales', query: { from: daysBefore(to, 29), to } };
  });
  protected readonly low = apiResource(pageSchema(managedProductSchema), () => ({
    path: '/products/managed',
    query: { status: 'active', maxStock: LOW_STOCK, sort: 'stock', order: 'asc', pageSize: 5 },
  }));
  protected readonly refunds = apiResource(pageSchema(refundSchema), () =>
    this.session.isStaff()
      ? { path: '/refunds', query: { status: 'by_hand', pageSize: 1 } }
      : undefined,
  );
}

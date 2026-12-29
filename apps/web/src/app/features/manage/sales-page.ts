import { Component, computed, inject, input } from '@angular/core';
import { PROBLEM_CODES, salesSchema } from '@el-marchi/contracts';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { apiResource } from '../../core/api/api';
import { Formats } from '../../core/i18n/formats';
import { Notice } from '../../ui/notice';
import { Price } from '../../core/price';
import { Scroller } from '../../ui/scroller';
import { daysBefore, isDay } from './days';
import { Filter, Filters } from './filters';
import { SalesChart } from './sales-chart';

@Component({
  selector: 'app-sales-page',
  imports: [Filter, Filters, Notice, Price, SalesChart, Scroller, TranslocoPipe],
  template: `
    <h1 class="pb-2 text-section">{{ 'manage.pages.sales' | transloco }}</h1>
    <p class="max-w-prose pb-6 text-quiet">{{ 'manage.sales.note' | transloco }}</p>
    <app-filters>
      <app-filter
        name="from"
        [label]="'manage.sales.from' | transloco"
        type="date"
        [value]="period().from"
      />
      <app-filter
        name="to"
        [label]="'manage.sales.to' | transloco"
        type="date"
        [value]="period().to"
      />
    </app-filters>
    @if (problem(); as text) {
      <app-notice kind="danger">{{ text }}</app-notice>
    } @else if (sales.value(); as report) {
      <app-sales-chart [days]="report.days" class="max-w-4xl pb-12" />
      <h2 class="pb-3 text-2xl">{{ 'manage.sales.byShop' | transloco }}</h2>
      <div [appScroller]="'manage.sales.byShop' | transloco" class="max-w-4xl border-t border-line">
        <table>
          <thead>
            <tr>
              <th scope="col">{{ 'manage.shop' | transloco }}</th>
              <th scope="col">{{ 'manage.pages.orders' | transloco }}</th>
              <th scope="col">{{ 'manage.sales.sold' | transloco }}</th>
              <th scope="col">{{ 'manage.sales.paid' | transloco }}</th>
            </tr>
          </thead>
          <tbody>
            @for (shop of report.shops; track shop.sellerId) {
              <tr>
                <th scope="row">
                  <bdi>{{ shop.name }}</bdi>
                </th>
                <td>{{ formats.number(shop.orders) }}</td>
                <td><app-price [value]="shop.sold" /></td>
                <td><app-price [value]="shop.paid" /></td>
              </tr>
            } @empty {
              <tr>
                <td colspan="4" class="text-quiet">{{ 'activity.none' | transloco }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    } @else {
      <div class="skeleton h-96"></div>
    }
  `,
})
export default class SalesPage {
  readonly from = input<string>();
  readonly to = input<string>();
  protected readonly formats = inject(Formats);
  private readonly texts = inject(TranslocoService);

  protected readonly period = computed(() => {
    const [from, to] = [this.from(), this.to()];
    const last = isDay(to) ? to : this.formats.today();
    return { from: isDay(from) ? from : daysBefore(last, 29), to: last };
  });
  protected readonly sales = apiResource(salesSchema, () => ({
    path: '/reports/sales',
    query: this.period(),
  }));
  protected readonly problem = computed(() => {
    const isBadPeriod = this.sales.problem()?.code === PROBLEM_CODES.validationFailed;
    return isBadPeriod ? this.texts.translate('manage.sales.badPeriod') : this.sales.problemText();
  });
}

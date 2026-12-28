import { Component, computed, inject, input } from '@angular/core';
import { PROBLEM_CODES, salesSchema } from '@el-marchi/contracts';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { apiResource } from '../../core/api/api';
import { problemOf } from '../../core/api/problem';
import { Formats } from '../../core/i18n/formats';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Button } from '../../ui/button';
import { Notice } from '../../ui/notice';
import { Price } from '../../ui/price';
import { Skeleton } from '../../ui/skeleton';
import { daysBefore, isDay } from './days';
import { Filters } from './filters';
import { SalesChart } from './sales-chart';

@Component({
  selector: 'app-sales-page',
  imports: [Button, Filters, Notice, Price, SalesChart, Skeleton, TranslocoPipe],
  template: `
    <h1 class="pb-2 text-section">{{ 'manage.pages.sales' | transloco }}</h1>
    <p class="max-w-prose pb-6 text-quiet">{{ 'manage.sales.note' | transloco }}</p>
    <form appFilters>
      <label>
        <span class="block pb-1 text-sm font-medium">{{ 'manage.sales.from' | transloco }}</span>
        <input type="date" name="from" [value]="period().from" class="control" />
      </label>
      <label>
        <span class="block pb-1 text-sm font-medium">{{ 'manage.sales.to' | transloco }}</span>
        <input type="date" name="to" [value]="period().to" class="control" />
      </label>
      <button appButton="secondary" type="submit">{{ 'manage.filter' | transloco }}</button>
    </form>
    @if (problem(); as text) {
      <app-notice kind="danger">{{ text }}</app-notice>
    } @else if (sales.value(); as report) {
      <app-sales-chart [days]="report.days" class="max-w-4xl pb-12" />
      <h2 class="pb-3 text-2xl">{{ 'manage.sales.byShop' | transloco }}</h2>
      <div
        role="region"
        tabindex="0"
        [attr.aria-label]="'manage.sales.byShop' | transloco"
        class="max-w-4xl overflow-x-auto border-t border-line"
      >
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
                <th scope="row" class="text-base! text-ink!">
                  <bdi>{{ shop.name }}</bdi>
                </th>
                <td>{{ formats.number(shop.orders) }}</td>
                <td><app-price [value]="shop.sold" [locale]="formats.tag()" /></td>
                <td><app-price [value]="shop.paid" [locale]="formats.tag()" /></td>
              </tr>
            } @empty {
              <tr>
                <td colspan="4" class="text-quiet">{{ 'manage.nothing' | transloco }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    } @else {
      <app-skeleton class="h-96" />
    }
  `,
})
export class SalesPage {
  readonly from = input<string>();
  readonly to = input<string>();
  protected readonly formats = inject(Formats);
  private readonly problems = inject(ProblemTexts);
  private readonly texts = inject(TranslocoService);

  protected readonly period = computed(() => {
    const [from, to] = [this.from(), this.to()];
    const last = isDay(to) ? to : this.formats.today();
    return { from: isDay(from) ? from : daysBefore(last, 29), to: last };
  });
  protected readonly sales = apiResource(
    salesSchema,
    () => ({ path: '/reports/sales', query: this.period() }),
    { sameWhile: () => true },
  );
  protected readonly problem = computed(() => {
    const error = this.sales.error();
    if (!error) return '';
    const problem = problemOf(error);
    return problem.code === PROBLEM_CODES.validationFailed
      ? this.texts.translate('manage.sales.badPeriod')
      : this.problems.of(problem);
  });
}

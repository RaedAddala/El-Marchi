import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { pageSchema, REFUND_STATUSES, refundSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { Api, apiResource } from '../../core/api/api';
import { Formats } from '../../core/i18n/formats';
import { Language } from '../../core/i18n/language';
import { Button } from '../../ui/button';
import { Price } from '../../ui/price';
import { injectActing } from './act';
import { Filters, pageNumber } from './filters';
import { ListFrame } from './list-frame';
import { StateBadge } from './state-badge';

@Component({
  selector: 'app-refunds-page',
  imports: [Button, Filters, ListFrame, Price, RouterLink, StateBadge, TranslocoPipe],
  template: `
    <h1 class="pb-2 text-section">{{ 'manage.pages.refunds' | transloco }}</h1>
    <p class="max-w-prose pb-6 text-quiet">{{ 'manage.refunds.note' | transloco }}</p>
    <form appFilters>
      <label>
        <span class="block pb-1 text-sm font-medium">{{ 'manage.state' | transloco }}</span>
        <select name="status" class="control">
          <option value="">{{ 'manage.any' | transloco }}</option>
          @for (one of STATUSES; track one) {
            <option [value]="one" [selected]="one === status()">
              {{ 'manage.refundStates.' + one | transloco }}
            </option>
          }
        </select>
      </label>
      <button appButton="secondary" type="submit">{{ 'manage.filter' | transloco }}</button>
    </form>
    <app-list-frame [list]="refunds" [label]="'manage.pages.refunds' | transloco">
      <table>
        <thead>
          <tr>
            <th scope="col">{{ 'order.number' | transloco }}</th>
            <th scope="col">{{ 'manage.refunds.amount' | transloco }}</th>
            <th scope="col">{{ 'manage.refunds.reason' | transloco }}</th>
            <th scope="col">{{ 'manage.orders.payment' | transloco }}</th>
            <th scope="col">{{ 'manage.when' | transloco }}</th>
            <th scope="col">{{ 'manage.state' | transloco }}</th>
          </tr>
        </thead>
        <tbody>
          @for (refund of refunds.value()?.items; track refund.id) {
            <tr>
              <th scope="row" class="text-base! whitespace-nowrap">
                <a
                  [routerLink]="orders()"
                  [queryParams]="{ q: refund.orderNumber }"
                  class="font-semibold text-action hover:underline"
                  ><bdi dir="ltr">{{ refund.orderNumber }}</bdi></a
                >
              </th>
              <td class="whitespace-nowrap">
                <app-price [value]="refund.amount" [locale]="formats.tag()" />
              </td>
              <td>{{ 'manage.reasons.' + refund.reason | transloco }}</td>
              <td class="whitespace-nowrap">{{ 'payment.' + refund.paymentMethod | transloco }}</td>
              <td class="whitespace-nowrap">
                <time [dateTime]="refund.createdAt">{{ formats.dateTime(refund.createdAt) }}</time>
              </td>
              <td class="whitespace-nowrap">
                @if (refund.status === 'by_hand') {
                  <button
                    appButton="secondary"
                    type="button"
                    [busy]="acting.isBusy()"
                    [attr.aria-label]="
                      'manage.refunds.sentFor' | transloco: { number: refund.orderNumber }
                    "
                    (click)="confirm(refund.id)"
                  >
                    {{ 'manage.refunds.sent' | transloco }}
                  </button>
                } @else {
                  <app-state-badge of="refundStates" [value]="refund.status" />
                }
              </td>
            </tr>
          }
        </tbody>
      </table>
    </app-list-frame>
  `,
})
export class RefundsPage {
  readonly status = input<string>();
  readonly page = input<string>();
  private readonly api = inject(Api);
  private readonly language = inject(Language);
  protected readonly formats = inject(Formats);
  protected readonly acting = injectActing();
  protected readonly STATUSES = REFUND_STATUSES;
  protected readonly orders = computed(() => this.language.home().concat('manage', 'orders'));
  private readonly known = computed(() => REFUND_STATUSES.find((one) => one === this.status()));
  protected readonly refunds = apiResource(
    pageSchema(refundSchema),
    () => ({
      path: '/refunds',
      query: { status: this.known(), page: pageNumber(this.page()) },
    }),
    { sameWhile: () => true },
  );

  protected async confirm(id: string): Promise<void> {
    await this.acting.run(
      () => this.api.run('POST', `/refunds/${id}/confirm`),
      'manage.refunds.confirmed',
    );
    this.refunds.reload();
  }
}

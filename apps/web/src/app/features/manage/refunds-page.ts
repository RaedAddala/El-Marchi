import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { pageSchema, REFUND_STATUSES, refundSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { Api, apiResource } from '../../core/api/api';
import { Language } from '../../core/i18n/language';
import { Button } from '../../ui/button';
import { Price } from '../../core/price';
import { injectActing } from '../../core/act';
import { pageNumber } from '../../ui/pagination';
import { Filter, Filters } from './filters';
import { ListFrame } from '../../core/list-frame';
import { StateBadge } from '../../core/state-badge';
import { Moment } from '../../core/moment';

@Component({
  selector: 'app-refunds-page',
  imports: [
    Button,
    Filter,
    Filters,
    ListFrame,
    Moment,
    Price,
    RouterLink,
    StateBadge,
    TranslocoPipe,
  ],
  template: `
    <h1 class="pb-2 text-section">{{ 'manage.pages.refunds' | transloco }}</h1>
    <p class="max-w-prose pb-6 text-quiet">{{ 'manage.refunds.note' | transloco }}</p>
    <app-filters>
      <app-filter
        name="status"
        [label]="'manage.state' | transloco"
        [choices]="STATUSES"
        texts="manage.refundStates"
        [value]="status()"
      />
    </app-filters>
    <app-list-frame [list]="refunds" [label]="'manage.pages.refunds' | transloco">
      <table>
        <thead>
          <tr>
            <th scope="col">{{ 'order.number' | transloco }}</th>
            <th scope="col">{{ 'manage.refunds.amount' | transloco }}</th>
            <th scope="col">{{ 'manage.refunds.reason' | transloco }}</th>
            <th scope="col">{{ 'order.payment' | transloco }}</th>
            <th scope="col">{{ 'activity.when' | transloco }}</th>
            <th scope="col">{{ 'manage.state' | transloco }}</th>
          </tr>
        </thead>
        <tbody>
          @for (refund of refunds.value()?.items; track refund.id) {
            <tr>
              <th scope="row" class="whitespace-nowrap">
                <a
                  [routerLink]="orders()"
                  [queryParams]="{ q: refund.orderNumber }"
                  class="font-semibold text-action hover:underline"
                  ><bdi dir="ltr">{{ refund.orderNumber }}</bdi></a
                >
              </th>
              <td class="whitespace-nowrap">
                <app-price [value]="refund.amount" />
              </td>
              <td>{{ 'manage.reasons.' + refund.reason | transloco }}</td>
              <td class="whitespace-nowrap">{{ 'payment.' + refund.paymentMethod | transloco }}</td>
              <td class="whitespace-nowrap">
                <app-moment [at]="refund.createdAt" />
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
                  <app-state-badge texts="manage.refundStates" [value]="refund.status" />
                }
              </td>
            </tr>
          }
        </tbody>
      </table>
    </app-list-frame>
  `,
})
export default class RefundsPage {
  readonly status = input<string>();
  readonly page = input<string>();
  private readonly api = inject(Api);
  private readonly language = inject(Language);
  protected readonly acting = injectActing();
  protected readonly STATUSES = REFUND_STATUSES;
  protected readonly orders = computed(() => this.language.home().concat('manage', 'orders'));
  private readonly known = computed(() => REFUND_STATUSES.find((one) => one === this.status()));
  protected readonly refunds = apiResource(pageSchema(refundSchema), () => ({
    path: '/refunds',
    query: { status: this.known(), page: pageNumber(this.page()) },
  }));

  protected async confirm(id: string): Promise<void> {
    await this.acting.run(
      () => this.api.run('POST', `/refunds/${id}/confirm`),
      'manage.refunds.confirmed',
    );
    this.refunds.reload();
  }
}

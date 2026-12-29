import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormField } from '@angular/forms/signals';
import {
  createdSchema,
  IDEMPOTENCY_KEY_HEADER,
  type ManagedOrder,
  pageSchema,
  refundSchema,
} from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import * as z from 'zod/mini';
import { Api, apiResource } from '../../core/api/api';
import { injectSending, schemaForm } from '../../core/forms';
import { Formats } from '../../core/i18n/formats';
import { Button } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { Price } from '../../core/price';
import { amountText } from './amount';
import { StateBadge } from '../../core/state-badge';
import { FormProblem } from '../../ui/form-problem';

@Component({
  selector: 'app-order-refunds',
  imports: [Button, Control, Field, FormField, FormProblem, Price, StateBadge, TranslocoPipe],
  template: `
    @if (refunds.value()?.items; as items) {
      @if (items.length > 0) {
        <h3 class="pb-2 text-lg">{{ 'manage.pages.refunds' | transloco }}</h3>
        <ul class="mb-6 border-t border-line">
          @for (refund of items; track refund.id) {
            <li class="flex flex-wrap items-center gap-3 border-b border-line py-3">
              <app-price [value]="refund.amount" />
              <span class="grow text-quiet">{{
                'manage.reasons.' + refund.reason | transloco
              }}</span>
              <app-state-badge texts="manage.refundStates" [value]="refund.status" />
            </li>
          }
        </ul>
      }
    }
    @if (left() > 0) {
      <form method="post" novalidate (submit)="send($event)" class="flex flex-col gap-4">
        <app-form-problem [text]="sending.problem()" />
        <div class="flex flex-wrap items-start gap-3">
          <app-field
            [label]="'manage.orders.giveBack' | transloco: { currency: formats.currency() }"
            [hint]="'manage.orders.atMost' | transloco: { amount: formats.fromMinor(left()) }"
          >
            <input inputmode="decimal" dir="ltr" [formField]="form.amount" />
          </app-field>
          <button
            appButton="secondary"
            type="submit"
            [busy]="form().submitting()"
            class="mt-[1.9rem]"
          >
            {{ 'manage.orders.giveBackNow' | transloco }}
          </button>
        </div>
      </form>
    }
  `,
})
export class OrderRefunds {
  readonly order = input.required<ManagedOrder>();
  readonly changed = output();
  private readonly api = inject(Api);
  protected readonly formats = inject(Formats);

  protected readonly refunds = apiResource(
    pageSchema(refundSchema),
    () => ({ path: '/refunds', query: { orderId: this.order().id, pageSize: 100 } }),
    { sameWhile: () => this.order().id },
  );
  protected readonly left = computed(() => {
    const { paymentStatus, total } = this.order();
    const refunds = this.refunds.value()?.items;
    if (paymentStatus !== 'paid' || !refunds) return 0;
    return total.amount - refunds.reduce((sum, { amount }) => sum + amount.amount, 0);
  });
  private key = crypto.randomUUID();
  protected readonly sending = injectSending();
  protected readonly form = schemaForm(
    signal({ amount: '' }),
    z.object({ amount: amountText(this.formats) }),
    'refund',
  );

  protected async send(event: Event): Promise<void> {
    await this.sending.send(
      event,
      this.form,
      async (typed) => {
        const amount = this.formats.toMinor(typed.amount) ?? 0;
        const headers = { [IDEMPOTENCY_KEY_HEADER]: this.key };
        const path = `/orders/${this.order().id}/refunds` as const;
        await this.api.send('POST', path, { amount }, createdSchema, headers);
        this.key = crypto.randomUUID();
        this.form().reset({ amount: '' });
        this.refunds.reload();
        this.changed.emit();
      },
      'manage.orders.givenBack',
    );
  }
}

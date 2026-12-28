import { Component, computed, inject, input, output, signal } from '@angular/core';
import { form, FormField, validateStandardSchema } from '@angular/forms/signals';
import { IDEMPOTENCY_KEY_HEADER, type Order, pageSchema, refundSchema } from '@el-marchi/contracts';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import * as z from 'zod/mini';
import { Api, apiResource } from '../../core/api/api';
import { sendForm } from '../../core/forms';
import { Formats } from '../../core/i18n/formats';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Button } from '../../ui/button';
import { Control, Field } from '../../ui/field';
import { Notice } from '../../ui/notice';
import { Price } from '../../ui/price';
import { Toasts } from '../../ui/toast';
import { amountText } from './amount';
import { StateBadge } from './state-badge';

/** What was given back of an order, and giving back more. */
@Component({
  selector: 'app-order-refunds',
  imports: [Button, Control, Field, FormField, Notice, Price, StateBadge, TranslocoPipe],
  template: `
    @if (refunds.value()?.items; as items) {
      @if (items.length > 0) {
        <h3 class="pb-2 text-lg">{{ 'manage.pages.refunds' | transloco }}</h3>
        <ul class="mb-6 border-t border-line">
          @for (refund of items; track refund.id) {
            <li class="flex flex-wrap items-center gap-3 border-b border-line py-3">
              <app-price [value]="refund.amount" [locale]="formats.tag()" />
              <span class="grow text-quiet">{{
                'manage.reasons.' + refund.reason | transloco
              }}</span>
              <app-state-badge of="refundStates" [value]="refund.status" />
            </li>
          }
        </ul>
      }
    }
    @if (left() > 0) {
      <form method="post" novalidate (submit)="send($event)" class="flex flex-col gap-4">
        @if (problem(); as text) {
          <app-notice kind="danger">{{ text }}</app-notice>
        }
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
  readonly order = input.required<Order>();
  readonly changed = output();
  private readonly api = inject(Api);
  private readonly problems = inject(ProblemTexts);
  private readonly texts = inject(TranslocoService);
  private readonly toasts = inject(Toasts);
  protected readonly formats = inject(Formats);

  protected readonly refunds = apiResource(
    pageSchema(refundSchema),
    () => ({ path: '/refunds', query: { orderId: this.order().id, pageSize: 100 } }),
    { sameWhile: () => this.order().id },
  );
  /** Also what is still on its way back counts. */
  protected readonly left = computed(() => {
    const { paymentStatus, total } = this.order();
    const refunds = this.refunds.value()?.items;
    if (paymentStatus !== 'paid' || !refunds) return 0;
    return total.amount - refunds.reduce((sum, { amount }) => sum + amount.amount, 0);
  });
  /** The same until it has gone through: sent twice, it is paid back once. */
  private key = crypto.randomUUID();
  protected readonly problem = signal('');
  protected readonly form = form(
    signal({ amount: '' }),
    (path) => {
      validateStandardSchema(path, z.object({ amount: amountText(this.formats) }));
    },
    { name: 'refund' },
  );

  protected async send(event: Event): Promise<void> {
    event.preventDefault();
    this.problem.set('');
    const problem = await sendForm(this.form, async (typed) => {
      const amount = this.formats.toMinor(typed.amount) ?? 0;
      const headers = { [IDEMPOTENCY_KEY_HEADER]: this.key };
      const path = `/orders/${this.order().id}/refunds` as const;
      await this.api.send('POST', path, { amount }, refundSchema, headers);
      this.key = crypto.randomUUID();
      this.form().reset({ amount: '' });
      this.toasts.show('success', this.texts.translate('manage.orders.givenBack'));
      this.refunds.reload();
      this.changed.emit();
    });
    if (problem) this.problem.set(this.problems.of(problem));
  }
}

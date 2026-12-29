import {
  afterRenderEffect,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { orderSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { AddressText } from '../../core/address-text';
import { injectActing } from '../../core/act';
import { Api, apiResource } from '../../core/api/api';
import { Formats } from '../../core/i18n/formats';
import { Language } from '../../core/i18n/language';
import { OnlinePayment } from '../../core/online-payment';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Notice } from '../../ui/notice';
import { Thumb } from '../../ui/thumb';
import { Price } from '../../core/price';
import { StateBadge } from '../../core/state-badge';
import { Moment } from '../../core/moment';

const SECOND_MS = 1000;
const WAITS = [1, 2, 3, 5, 8, 13, 21, 34].map((seconds) => seconds * SECOND_MS);

@Component({
  selector: 'app-order-page',
  imports: [
    AddressText,
    Button,
    Dialog,
    Moment,
    Notice,
    Price,
    RouterLink,
    StateBadge,
    Thumb,
    TranslocoPipe,
  ],
  templateUrl: './order-page.html',
})
export default class OrderPage {
  readonly id = input.required<string>();
  readonly placed = input<string>();
  readonly returned = input<string>();

  protected readonly language = inject(Language);
  protected readonly formats = inject(Formats);
  private readonly api = inject(Api);

  protected readonly answer = apiResource(orderSchema, () => ({ path: `/me/orders/${this.id()}` }));
  protected readonly order = linkedSignal(() => this.answer.value());
  protected readonly payment = inject(OnlinePayment);
  protected readonly isUnpaidOnline = computed(() => {
    const order = this.order();
    return order?.paymentStatus === 'unpaid' && order.paymentInstructions === null;
  });
  protected readonly isPaid = computed(() =>
    ['paid', 'refunded'].includes(this.order()?.paymentStatus ?? ''),
  );
  private readonly looks = signal(0);
  protected readonly isWaiting = computed(
    () => this.returned() !== undefined && this.isUnpaidOnline() && this.looks() < WAITS.length,
  );
  protected readonly isThanked = computed(() => {
    const order = this.order();
    if (order?.parcels.every(({ state }) => state === 'cancelled')) return false;
    const isPaidNow = this.returned() !== undefined && order?.paymentStatus === 'paid';
    return this.placed() !== undefined || isPaidNow;
  });
  protected readonly refundDue = computed(() => {
    const order = this.order();
    if (order?.paymentStatus !== 'paid') return undefined;
    const amount = order.cancelled.amount - order.refunded.amount;
    return amount > 0 ? { ...order.cancelled, amount } : undefined;
  });
  protected readonly isAsking = signal(false);
  protected readonly acting = injectActing();

  constructor() {
    afterRenderEffect((onCleanup) => {
      if (!this.isWaiting()) return;
      const timer = setTimeout(() => {
        this.answer.reload();
        this.looks.update((looks) => looks + 1);
      }, WAITS[this.looks()]);
      onCleanup(() => {
        clearTimeout(timer);
      });
    });
  }

  protected async cancel(): Promise<void> {
    const isDone = await this.acting.run(async () => {
      const path = `/me/orders/${this.id()}/cancel` as const;
      this.order.set(await this.api.send('POST', path, null, orderSchema));
    }, 'order.cancelled');
    if (!isDone) this.answer.reload();
    this.isAsking.set(false);
  }
}

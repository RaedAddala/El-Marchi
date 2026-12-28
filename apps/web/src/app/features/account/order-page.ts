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
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { AddressText } from '../../core/address-text';
import { Api, apiResource } from '../../core/api/api';
import { problemOf } from '../../core/api/problem';
import { Formats } from '../../core/i18n/formats';
import { Language } from '../../core/i18n/language';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { OnlinePayment } from '../../core/online-payment';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Link } from '../../ui/link';
import { Notice } from '../../ui/notice';
import { Picture } from '../../ui/picture';
import { plateFor } from '../../ui/plates';
import { Price } from '../../ui/price';
import { Skeleton } from '../../ui/skeleton';
import { Toasts } from '../../ui/toast';
import { OrderStatus } from './order-status';

const SECOND_MS = 1000;
/** Between two looks at an order whose payment was just made: about a minute and a half in all. */
const WAITS = [1, 2, 3, 5, 8, 13, 21, 34].map((seconds) => seconds * SECOND_MS);

/** Also what one sees after ordering, with `?placed`, and after paying, with `?returned`. */
@Component({
  selector: 'app-order-page',
  imports: [
    AddressText,
    Button,
    Dialog,
    Link,
    Notice,
    OrderStatus,
    Picture,
    Price,
    RouterLink,
    Skeleton,
    TranslocoPipe,
  ],
  templateUrl: './order-page.html',
})
export class OrderPage {
  readonly id = input.required<string>();
  readonly placed = input<string>();
  readonly returned = input<string>();

  protected readonly language = inject(Language);
  protected readonly formats = inject(Formats);
  protected readonly plateFor = plateFor;
  private readonly api = inject(Api);
  private readonly problems = inject(ProblemTexts);
  private readonly texts = inject(TranslocoService);
  private readonly toasts = inject(Toasts);

  protected readonly answer = apiResource(orderSchema, () => ({ path: `/me/orders/${this.id()}` }));
  protected readonly order = linkedSignal(() => this.answer.value());
  protected readonly problem = computed(() => {
    const error = this.answer.error();
    return error ? this.problems.of(problemOf(error)) : '';
  });
  protected readonly payment = inject(OnlinePayment);
  protected readonly isUnpaidOnline = computed(() => {
    const order = this.order();
    return order?.paymentStatus === 'unpaid' && order.paymentInstructions === null;
  });
  protected readonly isPaid = computed(() =>
    ['paid', 'refunded'].includes(this.order()?.paymentStatus ?? ''),
  );
  private readonly looks = signal(0);
  /** Until the provider has told the store, which coming back does not. */
  protected readonly isWaiting = computed(
    () => this.returned() !== undefined && this.isUnpaidOnline() && this.looks() < WAITS.length,
  );
  protected readonly isThanked = computed(() => {
    const order = this.order();
    if (order?.parcels.every(({ status }) => status === 'cancelled')) return false;
    const isPaidNow = this.returned() !== undefined && order?.paymentStatus === 'paid';
    return this.placed() !== undefined || isPaidNow;
  });
  /** Of what was paid for and then cancelled, the part that is not back yet. */
  protected readonly refundDue = computed(() => {
    const order = this.order();
    if (order?.paymentStatus !== 'paid') return undefined;
    const amount = order.cancelled.amount - order.refunded.amount;
    return amount > 0 ? { ...order.cancelled, amount } : undefined;
  });
  protected readonly isAsking = signal(false);
  protected readonly isCancelling = signal(false);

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
    this.isCancelling.set(true);
    try {
      const path = `/me/orders/${this.id()}/cancel` as const;
      this.order.set(await this.api.send('POST', path, null, orderSchema));
      this.toasts.show('success', this.texts.translate('order.cancelled'));
    } catch (error) {
      this.toasts.show('danger', this.problems.of(problemOf(error)));
      this.answer.reload();
    } finally {
      this.isCancelling.set(false);
      this.isAsking.set(false);
    }
  }
}

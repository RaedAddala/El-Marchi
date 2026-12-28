import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  orderSchema,
  SELLER_ORDER_TRANSITIONS,
  type SellerOrderAction,
  sellerOrderSchema,
} from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { AddressText } from '../../core/address-text';
import { Api, apiResource } from '../../core/api/api';
import { problemOf } from '../../core/api/problem';
import { Formats } from '../../core/i18n/formats';
import { Language } from '../../core/i18n/language';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Session } from '../../core/session';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Link } from '../../ui/link';
import { Notice } from '../../ui/notice';
import { Price } from '../../ui/price';
import { Skeleton } from '../../ui/skeleton';
import { injectActing } from './act';
import { OrderRefunds } from './order-refunds';
import { StateBadge, stateOf } from './state-badge';

/** What one shop sends of an order. Staff also see all of the order below it. */
@Component({
  selector: 'app-order-page',
  imports: [
    AddressText,
    Button,
    Dialog,
    Link,
    Notice,
    OrderRefunds,
    Price,
    RouterLink,
    Skeleton,
    StateBadge,
    TranslocoPipe,
  ],
  templateUrl: './order-page.html',
})
export class OrderPage {
  readonly id = input.required<string>();
  private readonly api = inject(Api);
  private readonly language = inject(Language);
  private readonly problems = inject(ProblemTexts);
  protected readonly session = inject(Session);
  protected readonly formats = inject(Formats);
  protected readonly acting = injectActing();
  protected readonly stateOf = stateOf;
  protected readonly isAsking = signal(false);
  protected readonly orders = computed(() => this.language.home().concat('manage', 'orders'));

  private readonly answer = apiResource(sellerOrderSchema, () => ({
    path: `/seller-orders/${this.id()}`,
  }));
  protected readonly parcel = linkedSignal(() => this.answer.value());
  protected readonly whole = apiResource(
    orderSchema,
    () => {
      const orderId = this.parcel()?.orderId;
      return this.session.isStaff() && orderId ? { path: `/orders/${orderId}` } : undefined;
    },
    { sameWhile: () => this.id() },
  );
  protected readonly problem = computed(() => {
    const error = this.answer.error();
    return error ? this.problems.of(problemOf(error)) : '';
  });
  protected readonly actions = computed(() => {
    const parcel = this.parcel();
    return SELLER_ORDER_TRANSITIONS.filter(({ from }) => from === parcel?.status).map(
      ({ action }) => action,
    );
  });
  protected readonly isAwaiting = computed(() => {
    const parcel = this.parcel();
    return parcel !== undefined && stateOf(parcel) === 'awaiting_payment';
  });
  /** The way on, if there is one. */
  protected readonly next = computed(() =>
    this.isAwaiting() || this.parcel()?.paymentStatus === 'refunded'
      ? undefined
      : this.actions().find((action) => action !== 'cancel'),
  );

  protected async act(action: SellerOrderAction): Promise<void> {
    await this.acting.run(async () => {
      const path = `/seller-orders/${this.id()}/${action}` as const;
      this.parcel.set(await this.api.send('POST', path, null, sellerOrderSchema));
    }, `manage.orders.done.${action}`);
    this.isAsking.set(false);
    this.whole.reload();
  }

  protected async confirmPayment(orderId: string): Promise<void> {
    await this.acting.run(() => this.api.run('POST', `/orders/${orderId}/confirm-payment`));
    this.refresh();
  }

  protected refresh(): void {
    this.answer.reload();
    this.whole.reload();
  }
}

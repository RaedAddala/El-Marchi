import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  managedOrderSchema,
  SELLER_ORDER_TRANSITIONS,
  type SellerOrderAction,
  sellerOrderSchema,
} from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { AddressText } from '../../core/address-text';
import { Api, apiResource } from '../../core/api/api';
import { Formats } from '../../core/i18n/formats';
import { Language } from '../../core/i18n/language';
import { Session } from '../../core/session';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Notice } from '../../ui/notice';
import { Price } from '../../core/price';
import { Scroller } from '../../ui/scroller';
import { injectActing } from '../../core/act';
import { OrderRefunds } from './order-refunds';
import { StateBadge } from '../../core/state-badge';
import { Moment } from '../../core/moment';

@Component({
  selector: 'app-order-page',
  imports: [
    AddressText,
    Button,
    Dialog,
    Moment,
    Notice,
    OrderRefunds,
    Price,
    RouterLink,
    Scroller,
    StateBadge,
    TranslocoPipe,
  ],
  templateUrl: './order-page.html',
})
export default class OrderPage {
  readonly id = input.required<string>();
  private readonly api = inject(Api);
  private readonly language = inject(Language);
  protected readonly session = inject(Session);
  protected readonly formats = inject(Formats);
  protected readonly acting = injectActing();
  protected readonly isAsking = signal(false);
  protected readonly orders = computed(() => this.language.home().concat('manage', 'orders'));

  protected readonly answer = apiResource(sellerOrderSchema, () => ({
    path: `/seller-orders/${this.id()}`,
  }));
  protected readonly parcel = linkedSignal(() => this.answer.value());
  protected readonly whole = apiResource(managedOrderSchema, () => {
    const orderId = this.parcel()?.orderId;
    return this.session.isStaff() && orderId ? { path: `/orders/${orderId}` } : undefined;
  });
  protected readonly actions = computed(() => {
    const state = this.parcel()?.state;
    const status = state === 'awaiting_payment' ? 'pending' : state;
    return SELLER_ORDER_TRANSITIONS.filter(({ from }) => from === status).map(
      ({ action }) => action,
    );
  });
  protected readonly next = computed(() => {
    const parcel = this.parcel();
    if (parcel?.state === 'awaiting_payment' || parcel?.paymentStatus === 'refunded') {
      return undefined;
    }
    return this.actions().find((action) => action !== 'cancel');
  });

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

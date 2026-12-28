import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  type Address,
  addressSchema,
  IDEMPOTENCY_KEY_HEADER,
  MAX_ADDRESSES,
  ORDER_PROBLEM_CODES,
  orderSchema,
  pageSchema,
  quoteSchema,
} from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { AddressForm } from '../../core/address-form';
import { AddressText } from '../../core/address-text';
import { Api, apiResource } from '../../core/api/api';
import { problemOf } from '../../core/api/problem';
import { CartStore } from '../../core/cart';
import { Head } from '../../core/head';
import { Formats } from '../../core/i18n/formats';
import { Language } from '../../core/i18n/language';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { OnlinePayment } from '../../core/online-payment';
import { Button } from '../../ui/button';
import { Link } from '../../ui/link';
import { Notice } from '../../ui/notice';
import { Price } from '../../ui/price';
import { Skeleton } from '../../ui/skeleton';
import { StateMessage } from '../../ui/state-message';

@Component({
  selector: 'app-checkout-page',
  imports: [
    AddressForm,
    AddressText,
    Button,
    Link,
    Notice,
    Price,
    RouterLink,
    Skeleton,
    StateMessage,
    TranslocoPipe,
  ],
  templateUrl: './checkout-page.html',
})
export class CheckoutPage {
  protected readonly language = inject(Language);
  protected readonly formats = inject(Formats);
  protected readonly cart = inject(CartStore);
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly problems = inject(ProblemTexts);

  protected readonly most = MAX_ADDRESSES;
  protected readonly codes = ORDER_PROBLEM_CODES;
  /** The same for each try, so that a second one after a lost answer orders nothing twice. */
  private readonly key = crypto.randomUUID();

  protected readonly addresses = apiResource(
    pageSchema(addressSchema),
    () => ({ path: '/me/addresses', query: { pageSize: MAX_ADDRESSES } }),
    { sameWhile: () => true },
  );
  protected readonly isAdding = signal(false);
  private readonly added = signal<string | undefined>(undefined);
  /** The newest, until another one is chosen. */
  protected readonly addressId = linkedSignal<Address[] | undefined, string | undefined>({
    source: () => this.addresses.value()?.items,
    computation: (items, before) =>
      items?.find(({ id }) => id === (this.added() ?? before?.value))?.id ?? items?.[0]?.id,
  });

  protected readonly quote = apiResource(
    quoteSchema,
    () => {
      const addressId = this.addressId();
      // Read so that another cart is another quote.
      const total = this.cart.total();
      if (addressId === undefined || total === undefined || !this.cart.isSettled()) {
        return undefined;
      }
      return { path: '/me/checkout', query: { addressId } };
    },
    { sameWhile: () => true },
  );
  protected readonly isEmpty = computed(
    () => this.cart.isSettled() && this.cart.lines()?.length === 0 && !this.isPlacing(),
  );
  protected readonly method = linkedSignal<string[], string | undefined>({
    source: () => this.quote.value()?.paymentMethods ?? [],
    computation: (methods, before) =>
      methods.find((method) => method === before?.value) ?? methods[0],
  });

  private readonly payment = inject(OnlinePayment);
  protected readonly isPlacing = signal(false);
  protected readonly problem = signal('');

  constructor() {
    inject(Head).setTitle('checkout.title', { isPublic: false });
  }

  protected use({ id }: Address): void {
    this.added.set(id);
    this.isAdding.set(false);
    this.addresses.reload();
  }

  protected choose(id: string): void {
    this.added.set(undefined);
    this.addressId.set(id);
  }

  protected async place(): Promise<void> {
    const [addressId, paymentMethod, quote] = [this.addressId(), this.method(), this.quote.value()];
    if (addressId === undefined || paymentMethod === undefined || !quote) return;
    this.problem.set('');
    this.isPlacing.set(true);
    try {
      const wanted = { addressId, paymentMethod, total: quote.total.amount };
      const headers = { [IDEMPOTENCY_KEY_HEADER]: this.key };
      const order = await this.api.send('POST', '/me/orders', wanted, orderSchema, headers);
      this.cart.load();
      await this.router.navigate(this.language.home().concat('account', 'orders', order.id), {
        queryParams: order.canBePaid ? {} : { placed: true },
        replaceUrl: true,
      });
      // From there, so that the order is what one comes back to.
      if (order.canBePaid) await this.payment.open(order.id);
    } catch (error) {
      this.problem.set(this.problems.of(problemOf(error)));
      this.isPlacing.set(false);
      // What it was refused for is in the new answer.
      this.cart.load();
    }
  }
}

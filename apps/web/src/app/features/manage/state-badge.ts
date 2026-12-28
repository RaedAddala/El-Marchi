import { Component, computed, input } from '@angular/core';
import type { SellerOrder, SellerOrderState } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { Badge } from '../../ui/badge';

const DONE = ['delivered', 'paid', 'active', 'done'];
const OVER = ['cancelled', 'archived', 'disabled', 'suspended'];

/** A shop does not begin with what is not paid yet. */
export const stateOf = ({
  status,
  paymentStatus,
}: Pick<SellerOrder, 'status' | 'paymentStatus'>): SellerOrderState =>
  status === 'pending' && paymentStatus === 'unpaid' ? 'awaiting_payment' : status;

/** The state of an order, a product, a shop, an account or a refund. */
@Component({
  selector: 'app-state-badge',
  imports: [Badge, TranslocoPipe],
  template: `<app-badge [kind]="kind()">{{
    'manage.' + of() + '.' + value() | transloco: { count: 1 }
  }}</app-badge>`,
})
export class StateBadge {
  readonly of = input.required<
    'states' | 'payment' | 'productStates' | 'accountStates' | 'refundStates'
  >();
  readonly value = input.required<string>();
  protected readonly kind = computed(() => {
    if (DONE.includes(this.value())) return 'success';
    return OVER.includes(this.value()) ? 'danger' : 'plain';
  });
}

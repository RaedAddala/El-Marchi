import { Component, computed, input } from '@angular/core';
import type { SellerOrderStatus } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { Badge } from '../../ui/badge';

@Component({
  selector: 'app-order-status',
  imports: [Badge, TranslocoPipe],
  template: `<app-badge [kind]="kind()">{{ 'order.status.' + value() | transloco }}</app-badge>`,
})
export class OrderStatus {
  readonly value = input.required<SellerOrderStatus>();
  protected readonly kind = computed(() => {
    const status = this.value();
    if (status === 'cancelled') return 'danger';
    return status === 'delivered' ? 'success' : 'plain';
  });
}

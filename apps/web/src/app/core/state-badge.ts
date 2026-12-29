import { Component, computed, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { Badge } from '../ui/badge';

const DONE = ['delivered', 'paid', 'active', 'done'];
const OVER = ['cancelled', 'archived', 'disabled', 'suspended'];

@Component({
  selector: 'app-state-badge',
  imports: [Badge, TranslocoPipe],
  template: `<app-badge [kind]="kind()">{{
    texts() + '.' + value() | transloco: { count: 1 }
  }}</app-badge>`,
})
export class StateBadge {
  readonly texts = input.required<string>();
  readonly value = input.required<string>();
  protected readonly kind = computed(() => {
    if (DONE.includes(this.value())) return 'success';
    return OVER.includes(this.value()) ? 'danger' : 'plain';
  });
}

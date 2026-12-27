import { Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-notice',
  host: { '[attr.role]': 'role()', '[class]': 'classes()' },
  template: '<ng-content />',
})
export class Notice {
  readonly kind = input<'danger' | 'success' | 'plain'>('plain');
  protected readonly role = computed(() => (this.kind() === 'danger' ? 'alert' : 'status'));
  protected readonly classes = computed(() => {
    const colours = { danger: 'bg-danger-tint', success: 'bg-success-tint', plain: 'bg-tint' };
    return `block rounded-control p-4 text-[0.9375rem] text-ink ${colours[this.kind()]}`;
  });
}

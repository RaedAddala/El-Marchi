import { Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-badge',
  host: { '[class]': 'classes()' },
  template: '<ng-content />',
})
export class Badge {
  readonly kind = input<'plain' | 'success' | 'danger'>('plain');
  protected readonly classes = computed(() => {
    const colours = {
      plain: 'bg-tint text-ink',
      success: 'bg-success-tint text-success',
      danger: 'bg-danger-tint text-danger',
    };
    return `inline-block rounded-control px-2.5 py-0.5 text-sm font-medium ${colours[this.kind()]}`;
  });
}

import { Component, computed, inject, input } from '@angular/core';
import type { Delivery } from '@el-marchi/contracts';
import { Places } from './places';

@Component({
  selector: 'app-address-text',
  template: `
    <address class="not-italic">
      <span class="block font-medium"
        ><bdi>{{ value().name }}</bdi></span
      >
      @for (line of lines(); track $index) {
        <span class="block text-quiet"
          ><bdi>{{ line }}</bdi></span
        >
      }
      <span dir="ltr" class="text-quiet">{{ value().phone }}</span>
    </address>
  `,
})
export class AddressText {
  readonly value = input.required<Delivery>();
  private readonly places = inject(Places);

  protected readonly lines = computed(() => {
    const { line1, line2, postalCode, city, region } = this.value();
    const town = [postalCode, city].filter(Boolean).join(' ');
    const name = this.places.regionName(region);
    return [line1, line2, town, name === city ? null : name].filter(Boolean);
  });
}

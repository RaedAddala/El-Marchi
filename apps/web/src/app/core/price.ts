import { Component, computed, inject, input } from '@angular/core';
import { Formats } from './i18n/formats';

interface Amount {
  readonly amount: number;
  readonly currency: string;
}

function formatAmount({ amount, currency }: Amount, locale: string): string {
  const format = new Intl.NumberFormat(locale, { style: 'currency', currency });
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
  return format.format(amount / 10 ** digits);
}

@Component({
  selector: 'app-price',
  // A price keeps its own direction within a line of the other one.
  host: { class: 'font-semibold tabular-nums [unicode-bidi:isolate]' },
  template: '{{ text() }}',
})
export class Price {
  readonly value = input.required<Amount>();
  private readonly formats = inject(Formats);
  protected readonly text = computed(() => formatAmount(this.value(), this.formats.tag()));
}

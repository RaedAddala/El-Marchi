import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import type { Sales } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { Formats } from '../../core/i18n/formats';
import { Price } from '../../ui/price';

type Money = Sales['days'][number]['sold'];

interface Column {
  readonly label: string;
  readonly orders: number;
  readonly sold: Money;
}

/** Narrower columns than these could not be told apart on a phone. */
const MOST_DAYS = 92;

/** What was sold, day by day. The values are also in a table, for whoever cannot point at them. */
@Component({
  selector: 'app-sales-chart',
  imports: [Price, TranslocoPipe],
  host: { class: 'block' },
  template: `
    <p class="flex flex-wrap items-baseline gap-x-4">
      <app-price [value]="shown().sold" [locale]="formats.tag()" class="text-section" />
      <span>{{ 'manage.sales.orders' | transloco: { count: shown().orders } }}</span>
      <span class="ms-auto text-note text-quiet">{{ shown().label }}</span>
    </p>
    <div aria-hidden="true" class="relative pt-7" (pointerleave)="pointed.set(undefined)">
      <p class="absolute inset-x-0 top-0 border-b border-line pb-0.5 text-sm text-quiet">
        <app-price [value]="most()" [locale]="formats.tag()" class="font-normal" />
      </p>
      <div class="flex h-40 gap-0.5 border-b border-edge">
        @for (column of columns(); track column.label) {
          <div
            class="group flex min-w-0 flex-1 items-end justify-center"
            (pointerenter)="pointed.set(column)"
          >
            <div
              class="w-full max-w-6 rounded-t-[4px] bg-action group-hover:bg-action-strong"
              [style.height.%]="heightOf(column)"
            ></div>
          </div>
        }
      </div>
      <p class="flex justify-between pt-1 text-sm text-quiet">
        <span>{{ columns().at(0)?.label }}</span>
        <span>{{ columns().at(-1)?.label }}</span>
      </p>
    </div>
    <details class="pt-2">
      <summary class="min-h-11 cursor-pointer py-2 text-note text-action underline">
        {{ 'manage.sales.asTable' | transloco }}
      </summary>
      <div
        role="region"
        tabindex="0"
        [attr.aria-label]="'manage.sales.byDay' | transloco"
        class="max-h-80 overflow-auto"
      >
        <table>
          <thead>
            <tr>
              <th scope="col">{{ 'manage.sales.day' | transloco }}</th>
              <th scope="col">{{ 'manage.pages.orders' | transloco }}</th>
              <th scope="col">{{ 'manage.sales.sold' | transloco }}</th>
            </tr>
          </thead>
          <tbody>
            @for (column of columns(); track column.label) {
              <tr>
                <td>{{ column.label }}</td>
                <td>{{ formats.number(column.orders) }}</td>
                <td><app-price [value]="column.sold" [locale]="formats.tag()" /></td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </details>
  `,
})
export class SalesChart {
  readonly days = input.required<Sales['days']>();
  protected readonly formats = inject(Formats);

  protected readonly columns = computed((): Column[] => {
    const days = this.days();
    if (days.length <= MOST_DAYS)
      return days.map((day) => this.sum([day], this.formats.day(day.day)));
    const months = [...new Set(days.map(({ day }) => day.slice(0, 7)))];
    return months.map((month) =>
      this.sum(
        days.filter(({ day }) => day.startsWith(month)),
        this.formats.month(month),
      ),
    );
  });
  protected readonly most = computed(() =>
    this.columns().reduce((most, { sold }) => (sold.amount > most.amount ? sold : most), {
      ...this.total().sold,
      amount: 0,
    }),
  );
  /** Another period has other columns. */
  protected readonly pointed = linkedSignal<Column[], Column | undefined>({
    source: this.columns,
    computation: () => undefined,
  });
  protected readonly shown = computed(() => this.pointed() ?? this.total());

  private readonly total = computed(() => {
    const days = this.days();
    const [first, last] = [days.at(0)?.day, days.at(-1)?.day];
    return this.sum(days, first && last ? this.formats.days(first, last) : '');
  });

  protected heightOf({ sold }: Column): number {
    const most = this.most().amount;
    return most === 0 ? 0 : (sold.amount / most) * 100;
  }

  private sum(days: Sales['days'], label: string): Column {
    return {
      label,
      orders: days.reduce((sum, { orders }) => sum + orders, 0),
      sold: {
        currency: days[0]?.sold.currency ?? '',
        amount: days.reduce((sum, { sold }) => sum + sold.amount, 0),
      },
    };
  }
}

import { Component, input } from '@angular/core';

@Component({
  selector: 'app-table',
  template: `
    <div role="region" tabindex="0" [attr.aria-label]="label()" class="overflow-x-auto">
      <ng-content />
    </div>
  `,
  styles: `
    :host ::ng-deep table {
      width: 100%;
      border-collapse: collapse;
      text-align: start;
    }
    :host ::ng-deep :is(th, td) {
      padding-block: 0.75rem;
      padding-inline: 0 1rem;
      border-block-end: 1px solid var(--color-line);
      text-align: start;
    }
    :host ::ng-deep th {
      color: var(--color-quiet);
      font-size: 0.875rem;
      font-weight: 500;
    }
  `,
})
export class Table {
  readonly label = input.required<string>();
}

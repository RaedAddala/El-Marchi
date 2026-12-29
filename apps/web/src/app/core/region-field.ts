import { Component, inject, input } from '@angular/core';
import { type FieldTree, FormField } from '@angular/forms/signals';
import { TranslocoPipe } from '@jsverse/transloco';
import { Control, Field } from '../ui/field';
import { Places } from './places';

@Component({
  selector: 'app-region-field',
  imports: [Control, Field, FormField, TranslocoPipe],
  host: { class: 'contents' },
  template: `
    @if (places.regions().length > 0) {
      <app-field [label]="label()">
        <select [autocomplete]="autocomplete()" [formField]="region()">
          <option value="">{{ 'address.choose' | transloco }}</option>
          @for (one of places.regions(); track one.code) {
            <option [value]="one.code">{{ one.name }}</option>
          }
        </select>
      </app-field>
    }
  `,
})
export class RegionField {
  readonly label = input.required<string>();
  readonly region = input.required<FieldTree<string>>();
  readonly autocomplete = input<AutoFill>('off');
  protected readonly places = inject(Places);
}

import { Component, input, model } from '@angular/core';
import type { FormValueControl } from '@angular/forms/signals';
import { Field } from './field';
import { FieldNotes } from './field-notes';

export interface Choice {
  readonly value: string;
  readonly text: string;
}

@Component({
  selector: 'app-select-field',
  imports: [FieldNotes],
  host: { class: 'block' },
  template: `
    <label [for]="id" class="mb-1.5 block text-[0.9375rem] font-medium">{{ label() }}</label>
    <select
      #control
      [id]="id"
      [name]="name()"
      [disabled]="disabled()"
      [attr.aria-invalid]="error() ? true : null"
      [attr.aria-describedby]="describedBy()"
      (change)="value.set(control.value)"
      (blur)="leave()"
      class="min-h-12 w-full rounded-control border border-edge bg-surface px-3.5 text-base text-ink aria-invalid:border-2 aria-invalid:border-danger disabled:text-quiet"
    >
      @for (choice of choices(); track choice.value) {
        <option [value]="choice.value" [selected]="choice.value === value()">
          {{ choice.text }}
        </option>
      }
    </select>
    <app-field-notes [fieldId]="id" [error]="error()" [hint]="hint()" />
  `,
})
export class SelectField extends Field implements FormValueControl<string> {
  readonly value = model('');
  readonly choices = input.required<readonly Choice[]>();
}

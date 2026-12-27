import { Component, input, model } from '@angular/core';
import type { FormValueControl } from '@angular/forms/signals';
import { Field } from './field';
import { FieldNotes } from './field-notes';
import type { Choice } from './select-field';

@Component({
  selector: 'app-radio-group',
  imports: [FieldNotes],
  host: { class: 'block' },
  template: `
    <fieldset [attr.aria-describedby]="describedBy()" [disabled]="disabled()">
      <legend class="mb-1 text-[0.9375rem] font-medium">{{ label() }}</legend>
      @for (choice of choices(); track choice.value) {
        <label class="flex min-h-11 items-center gap-3">
          <input
            type="radio"
            [name]="id"
            [value]="choice.value"
            [checked]="choice.value === value()"
            (change)="value.set(choice.value)"
            (blur)="leave()"
            class="size-5 shrink-0 accent-action"
          />
          <span>{{ choice.text }}</span>
        </label>
      }
    </fieldset>
    <app-field-notes [fieldId]="id" [error]="error()" [hint]="hint()" />
  `,
})
export class RadioGroup extends Field implements FormValueControl<string> {
  readonly value = model('');
  readonly choices = input.required<readonly Choice[]>();
}

import { Component, input, model } from '@angular/core';
import type { FormValueControl } from '@angular/forms/signals';
import { Field } from './field';
import { FieldNotes } from './field-notes';

type TextType = 'text' | 'email' | 'password' | 'tel' | 'date' | 'search';

@Component({
  selector: 'app-text-field',
  imports: [FieldNotes],
  host: { class: 'block' },
  template: `
    <label [for]="id" class="mb-1.5 block text-[0.9375rem] font-medium">{{ label() }}</label>
    <input
      #control
      [id]="id"
      [type]="type()"
      [name]="name()"
      [value]="value()"
      [disabled]="disabled()"
      [attr.autocomplete]="autocomplete()"
      [attr.inputmode]="inputMode() || null"
      [attr.maxlength]="maxCharacters()"
      [attr.dir]="direction() || null"
      [attr.aria-invalid]="error() ? true : null"
      [attr.aria-describedby]="describedBy()"
      (input)="value.set(control.value)"
      (blur)="leave()"
      class="min-h-12 w-full rounded-control border border-edge bg-surface px-3.5 text-base text-ink aria-invalid:border-2 aria-invalid:border-danger disabled:text-quiet"
    />
    <app-field-notes [fieldId]="id" [error]="error()" [hint]="hint()" />
  `,
})
export class TextField extends Field implements FormValueControl<string> {
  readonly value = model('');
  readonly type = input<TextType>('text');
  readonly autocomplete = input('off');
  readonly inputMode = input<'' | 'numeric' | 'decimal' | 'tel'>('');
  readonly direction = input<'' | 'ltr'>('');
  readonly maxCharacters = input<number | null>(null);
}

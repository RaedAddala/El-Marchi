import { Component, input } from '@angular/core';

@Component({
  selector: 'app-field-notes',
  host: { class: 'block' },
  template: `
    <p [id]="fieldId() + '-error'" class="text-sm text-danger" aria-live="polite">
      @if (error()) {
        <span class="block pt-2">{{ error() }}</span>
      }
    </p>
    @if (hint()) {
      <p [id]="fieldId() + '-hint'" class="pt-2 text-sm text-quiet">{{ hint() }}</p>
    }
  `,
})
export class FieldNotes {
  readonly fieldId = input.required<string>();
  readonly error = input('');
  readonly hint = input('');
}

import { Component, model } from '@angular/core';
import type { FormCheckboxControl } from '@angular/forms/signals';
import { Field } from './field';
import { FieldNotes } from './field-notes';

@Component({
  selector: 'app-switch',
  imports: [FieldNotes],
  host: { class: 'block' },
  template: `
    <label class="flex min-h-11 items-center gap-3">
      <input
        #control
        type="checkbox"
        role="switch"
        [id]="id"
        [name]="name()"
        [checked]="checked()"
        [disabled]="disabled()"
        [attr.aria-invalid]="error() ? true : null"
        [attr.aria-describedby]="describedBy()"
        (change)="checked.set(control.checked)"
        (blur)="leave()"
        class="relative h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full border-[1.5px] border-edge bg-surface transition-colors before:absolute before:start-0.5 before:top-1/2 before:size-5 before:-translate-y-1/2 before:rounded-full before:bg-edge before:transition-[inset-inline-start] checked:border-action checked:bg-action checked:before:start-[1.375rem] checked:before:bg-on-action"
      />
      <span>{{ label() }}</span>
    </label>
    <app-field-notes [fieldId]="id" [error]="error()" [hint]="hint()" />
  `,
})
export class Switch extends Field implements FormCheckboxControl {
  readonly checked = model(false);
}

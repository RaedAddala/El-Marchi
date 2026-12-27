import { Component, input, model } from '@angular/core';

@Component({
  selector: 'app-switch',
  host: { class: 'block' },
  template: `
    <label class="flex min-h-11 items-center gap-3">
      <input
        #control
        type="checkbox"
        role="switch"
        [checked]="checked()"
        [disabled]="disabled()"
        [attr.aria-describedby]="hint() ? 'switch-hint' : null"
        (change)="checked.set(control.checked)"
      />
      {{ label() }}
    </label>
    @if (hint()) {
      <p id="switch-hint" class="pt-2 text-sm text-quiet">{{ hint() }}</p>
    }
  `,
})
export class Switch {
  readonly label = input.required<string>();
  readonly hint = input('');
  readonly disabled = input(false);
  readonly checked = model(false);
}

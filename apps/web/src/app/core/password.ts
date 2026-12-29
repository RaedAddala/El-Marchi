import { Component, computed, input, signal } from '@angular/core';
import { type FieldTree, FormField } from '@angular/forms/signals';
import { translateSignal, TranslocoPipe } from '@jsverse/transloco';
import { Control, Field } from '../ui/field';
import { Icon } from '../ui/icon';

@Component({
  selector: 'app-password',
  imports: [Control, Field, FormField, Icon, TranslocoPipe],
  host: { class: 'block' },
  template: `
    @if (username() !== undefined) {
      <!-- For password managers. -->
      <input
        type="email"
        name="email"
        autocomplete="username"
        [value]="username()"
        readonly
        hidden
      />
    }
    <app-field
      [label]="label()"
      [hint]="autocomplete() === 'current-password' ? '' : ('fields.passwordHint' | transloco)"
    >
      <input
        #secret
        type="password"
        [autocomplete]="autocomplete()"
        dir="ltr"
        [formField]="field()"
        class="pe-12"
      />
      <button
        reveal
        type="button"
        (click)="toggle(secret)"
        class="absolute inset-e-0 bottom-0 grid size-12 place-items-center text-quiet hover:text-ink"
      >
        <app-icon [name]="isShown() ? 'eyeClosed' : 'eye'" />
        <span class="sr-only">{{ revealLabel() }}</span>
      </button>
    </app-field>
  `,
})
export class Password {
  readonly field = input.required<FieldTree<string>>();
  readonly label = input.required<string>();
  readonly autocomplete = input<'current-password' | 'new-password' | 'off'>('new-password');
  readonly username = input<string>();
  protected readonly isShown = signal(false);
  private readonly show = translateSignal('fields.showPassword');
  private readonly hide = translateSignal('fields.hidePassword');
  protected readonly revealLabel = computed(() => (this.isShown() ? this.hide() : this.show()));

  protected toggle(secret: HTMLInputElement): void {
    this.isShown.update((isShown) => !isShown);
    secret.type = this.isShown() ? 'text' : 'password';
  }
}

import {
  afterNextRender,
  Component,
  computed,
  contentChild,
  Directive,
  ElementRef,
  inject,
  input,
} from '@angular/core';
import { FormField } from '@angular/forms/signals';
import { FIELD_ERROR_TEXT } from './field-errors';

/** A label, a hint and what is wrong, around one of the browser's own fields. */
@Component({
  selector: 'app-field',
  host: { class: 'block' },
  template: `
    <div class="relative">
      <!-- eslint-disable-next-line @angular-eslint/template/label-has-associated-control -- the field is what comes between the tags -->
      <label>
        <span class="mb-1.5 block text-note font-medium">{{ label() }}</span>
        <ng-content />
      </label>
      <!-- Not within the label: its words would become part of the field's name. -->
      <ng-content select="app-reveal" />
    </div>
    <p [attr.id]="errorId()" class="text-sm text-danger" aria-live="polite">
      @if (error()) {
        <span class="block pt-2">{{ error() }}</span>
      }
    </p>
    @if (hint()) {
      <p [attr.id]="hintId()" class="pt-2 text-sm text-quiet">{{ hint() }}</p>
    }
  `,
})
export class Field {
  readonly label = input.required<string>();
  readonly hint = input('');
  private readonly control = contentChild(FormField);
  private readonly textOf = inject(FIELD_ERROR_TEXT);

  protected readonly errorId = computed(() => this.idOf('error'));
  protected readonly hintId = computed(() => this.idOf('hint'));

  /** Nobody is told of a mistake in a field they have not finished. */
  readonly error = computed(() => {
    const field = this.control()?.state();
    const [first] = field?.touched() ? field.errors() : [];
    return first ? this.textOf(first) : '';
  });
  readonly describedBy = computed(
    () =>
      [this.error() && this.errorId(), this.hint() && this.hintId()].filter(Boolean).join(' ') ||
      null,
  );

  private idOf(note: string): string | null {
    const field = this.control()?.state();
    return field ? `${field.name()}-${note}` : null;
  }
}

@Directive({
  // eslint-disable-next-line @angular-eslint/directive-selector -- goes wherever Angular's own `formField` goes
  selector: 'input[formField]:not([type=checkbox]), select[formField], textarea[formField]',
  host: {
    class: 'control',
    '[attr.aria-invalid]': 'field.error() ? true : null',
    '[attr.aria-describedby]': 'field.describedBy()',
  },
})
export class Control {
  protected readonly field = inject(Field);

  constructor() {
    // The page of the server can be typed into before the scripts are there.
    const typed = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement.value;
    const { state } = inject<FormField<string>>(FormField);
    afterNextRender(() => {
      if (typed && !state().value()) state().value.set(typed);
    });
  }
}

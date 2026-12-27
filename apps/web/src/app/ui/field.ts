import { computed, Directive, ElementRef, inject, input, model, output } from '@angular/core';
import { FIELD_ERROR_TEXT, newFieldId, type FieldProblem } from './field-errors';

@Directive()
export abstract class Field {
  readonly label = input.required<string>();
  readonly hint = input('');

  // These are set by `[formField]`, under the names Signal Forms expects.
  readonly errors = input<readonly FieldProblem[]>([]);
  readonly touched = model(false);
  readonly disabled = input(false);
  readonly name = input('');
  readonly touch = output();

  protected readonly id = newFieldId();
  private readonly textOf = inject(FIELD_ERROR_TEXT);

  /** Nobody is told of a mistake in a field they have not finished. */
  protected readonly error = computed(() => {
    const [first] = this.errors();
    return this.touched() && first ? this.textOf(first) : '';
  });

  protected readonly describedBy = computed(() => {
    const ids = [this.error() && `${this.id}-error`, this.hint() && `${this.id}-hint`];
    return ids.filter(Boolean).join(' ') || null;
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  focus(options?: FocusOptions): void {
    this.host.nativeElement.querySelector<HTMLElement>('input, select')?.focus(options);
  }

  protected leave(): void {
    this.touched.set(true);
    this.touch.emit();
  }
}

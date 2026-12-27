import {
  booleanAttribute,
  computed,
  Directive,
  ElementRef,
  inject,
  input,
  Renderer2,
} from '@angular/core';

type ButtonKind = 'primary' | 'secondary' | 'quiet' | 'danger';

const SHAPE =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-control border-[1.5px] px-5 text-base font-semibold no-underline transition-colors disabled:cursor-default disabled:border-line disabled:bg-line disabled:text-quiet aria-busy:cursor-progress';

const KINDS: Readonly<Record<ButtonKind, string>> = {
  primary:
    'border-action bg-action text-on-action hover:border-action-strong hover:bg-action-strong',
  secondary: 'border-action bg-transparent text-action hover:bg-tint',
  quiet: 'border-transparent bg-transparent text-ink hover:bg-tint',
  danger: 'border-danger bg-transparent text-danger hover:bg-danger-tint',
};

@Directive({
  selector: 'button[appButton], a[appButton], summary[appButton]',
  host: {
    '[class]': 'classes()',
    '[attr.aria-busy]': 'busy() || null',
  },
})
export class Button {
  readonly kind = input<ButtonKind | ''>('', { alias: 'appButton' });
  readonly busy = input(false, { transform: booleanAttribute });

  protected readonly classes = computed(() => `${SHAPE} ${KINDS[this.kind() || 'primary']}`);

  constructor() {
    const { nativeElement } = inject<ElementRef<HTMLElement>>(ElementRef);
    const hold = (event: Event): void => {
      if (!this.busy()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    // Capturing, so that it comes before the click handler of whoever uses the button.
    inject(Renderer2).listen(nativeElement, 'click', hold, { capture: true });
  }
}

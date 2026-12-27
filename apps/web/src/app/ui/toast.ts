import {
  afterRenderEffect,
  Component,
  type ElementRef,
  inject,
  input,
  Service,
  signal,
  viewChild,
} from '@angular/core';
import { Icon } from './icon';

export interface Toast {
  readonly id: number;
  readonly kind: 'success' | 'danger';
  readonly text: string;
}

const SHOWN_FOR_MS = 7000;

@Service()
export class Toasts {
  private readonly shown = signal<readonly Toast[]>([]);
  readonly all = this.shown.asReadonly();
  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();
  private last = 0;

  show(kind: Toast['kind'], text: string): void {
    // Good news is only worth the last of it; what went wrong stays until it is read.
    const old = this.shown().filter((toast) => kind === 'success' && toast.kind === 'success');
    for (const { id } of old) this.dismiss(id);
    this.last += 1;
    const toast = { id: this.last, kind, text };
    this.shown.update((toasts) => [...toasts, toast]);
    this.startClock(toast);
  }

  dismiss(id: number): void {
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
    this.shown.update((toasts) => toasts.filter((toast) => toast.id !== id));
  }

  /** While somebody reads them, none goes away. */
  hold(): void {
    for (const timer of this.timers.values()) clearTimeout(timer);
  }

  goOn(): void {
    this.hold();
    for (const toast of this.shown()) this.startClock(toast);
  }

  private startClock({ id }: Toast): void {
    this.timers.set(
      id,
      setTimeout(() => {
        this.dismiss(id);
      }, SHOWN_FOR_MS),
    );
  }
}

@Component({
  selector: 'app-toast-outlet',
  imports: [Icon],
  template: `
    <!-- Always in the page, so that a change is read out; a popover, so that it lies above all. -->
    <div
      #box
      popover="manual"
      role="status"
      (mouseenter)="toasts.hold()"
      (mouseleave)="toasts.goOn()"
      (focusin)="toasts.hold()"
      (focusout)="toasts.goOn()"
      class="fixed inset-x-4 top-auto bottom-4 mx-auto flex max-w-md flex-col gap-2 overflow-visible bg-transparent"
    >
      @for (toast of toasts.all(); track toast.id) {
        <div
          class="flex items-center gap-3 rounded-control border p-3 ps-4"
          [class]="
            toast.kind === 'danger'
              ? 'border-danger bg-danger-tint text-ink'
              : 'border-success bg-success-tint text-ink'
          "
        >
          <p class="grow">{{ toast.text }}</p>
          <button
            type="button"
            [attr.aria-label]="closeLabel()"
            (click)="toasts.dismiss(toast.id)"
            class="grid size-11 shrink-0 place-items-center"
          >
            <app-icon name="close" class="size-5" />
          </button>
        </div>
      }
    </div>
  `,
})
export class ToastOutlet {
  readonly closeLabel = input.required<string>();
  protected readonly toasts = inject(Toasts);
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');

  constructor() {
    afterRenderEffect(() => {
      const { nativeElement } = this.box();
      // Shown again each time, so that it comes to lie above a dialog opened since.
      nativeElement.hidePopover();
      if (this.toasts.all().length > 0) nativeElement.showPopover();
    });
  }
}

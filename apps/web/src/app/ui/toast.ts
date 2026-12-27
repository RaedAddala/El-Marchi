import { Component, inject, Injectable, input, signal } from '@angular/core';
import { Icon } from './icon';

export interface Toast {
  readonly id: number;
  readonly kind: 'success' | 'danger';
  readonly text: string;
}

const SHOWN_FOR_MS = 7000;

@Injectable({ providedIn: 'root' })
export class Toasts {
  private readonly shown = signal<readonly Toast[]>([]);
  readonly all = this.shown.asReadonly();
  private last = 0;

  show(kind: Toast['kind'], text: string): void {
    this.last += 1;
    const id = this.last;
    this.shown.update((toasts) => [...toasts, { id, kind, text }]);
    setTimeout(() => {
      this.dismiss(id);
    }, SHOWN_FOR_MS);
  }

  dismiss(id: number): void {
    this.shown.update((toasts) => toasts.filter((toast) => toast.id !== id));
  }
}

@Component({
  selector: 'app-toast-outlet',
  imports: [Icon],
  template: `
    <div
      role="status"
      aria-live="polite"
      class="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-md flex-col gap-2"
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
            <app-icon name="close" class="size-5!" />
          </button>
        </div>
      }
    </div>
  `,
})
export class ToastOutlet {
  readonly closeLabel = input.required<string>();
  protected readonly toasts = inject(Toasts);
}

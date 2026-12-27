import {
  afterRenderEffect,
  Component,
  type ElementRef,
  input,
  model,
  viewChild,
} from '@angular/core';
import { Icon } from './icon';
import { newId } from './new-id';

@Component({
  selector: 'app-dialog',
  imports: [Icon],
  template: `
    <dialog
      #dialog
      [attr.aria-labelledby]="id"
      closedby="any"
      (close)="open.set(false)"
      class="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-control border border-line bg-ground p-0 text-ink backdrop:bg-[rgb(16_24_41/0.6)]"
    >
      @if (open()) {
        <div class="p-6">
          <div class="flex items-start justify-between gap-4 pb-4">
            <h2 [id]="id" class="text-2xl">{{ heading() }}</h2>
            <button
              type="button"
              [attr.aria-label]="closeLabel()"
              (click)="open.set(false)"
              class="-me-2 -mt-1.5 grid size-11 place-items-center rounded-control hover:bg-tint"
            >
              <app-icon name="close" />
            </button>
          </div>
          <ng-content />
        </div>
      }
    </dialog>
  `,
})
export class Dialog {
  readonly open = model(false);
  readonly heading = input.required<string>();
  readonly closeLabel = input.required<string>();
  protected readonly id = newId();
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    afterRenderEffect(() => {
      const { nativeElement } = this.dialog();
      if (this.open() && !nativeElement.open) nativeElement.showModal();
      else if (!this.open() && nativeElement.open) nativeElement.close();
    });
  }
}

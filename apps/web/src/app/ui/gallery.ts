import { Component, type ElementRef, input, linkedSignal, viewChild } from '@angular/core';
import { Icon } from './icon';
import { Picture, type PictureSource } from './picture';

@Component({
  selector: 'app-gallery',
  imports: [Icon, Picture],
  template: `
    <div class="aspect-[4/5] overflow-hidden rounded-t-arch bg-plate-sky">
      <ul
        #strip
        [attr.aria-label]="label()"
        (scroll)="note()"
        class="flex size-full snap-x snap-mandatory [scrollbar-width:none] overflow-x-auto motion-safe:scroll-smooth"
      >
        @for (picture of pictures(); track picture.variants.at(-1)?.url) {
          <li class="size-full shrink-0 snap-center">
            <button
              type="button"
              (click)="enlarge()"
              class="relative block size-full cursor-zoom-in px-[12%] pt-[22%] pb-[6%] -outline-offset-4"
            >
              <app-picture
                [source]="picture"
                [alt]="name()"
                sizes="(min-width: 70rem) 34rem, (min-width: 52rem) 45vw, 90vw"
                [priority]="$first"
                class="size-full on-plate"
              />
              <span class="sr-only">{{ enlargeLabel()($index + 1) }}</span>
            </button>
          </li>
        }
      </ul>
    </div>
    @if (pictures().length > 1) {
      <ul class="flex flex-wrap gap-2 pt-3" [attr.aria-label]="label()">
        @for (picture of pictures(); track picture.variants.at(-1)?.url) {
          <li>
            <button
              type="button"
              [attr.aria-label]="pictureLabel()($index + 1)"
              [attr.aria-pressed]="$index === selected()"
              (click)="show($index)"
              class="block size-18 rounded-control border-2 border-transparent bg-plate-sky p-1.5 aria-pressed:border-action"
            >
              <app-picture [source]="picture" alt="" sizes="4rem" class="size-full on-plate" />
            </button>
          </li>
        }
      </ul>
    }
    <!-- On a phone, the browser closes it by its way back. -->
    <dialog
      #large
      [attr.aria-label]="name()"
      (close)="isLarge.set(false)"
      class="m-0 h-dvh max-h-none w-dvw max-w-none bg-plate-sky p-4 text-on-plate"
    >
      @if (isLarge() && pictures()[selected()]; as picture) {
        <form method="dialog" class="absolute inset-e-4 top-4 z-10">
          <button [attr.aria-label]="closeLabel()" class="grid size-11 place-items-center">
            <app-icon name="close" />
          </button>
        </form>
        <app-picture [source]="picture" [alt]="name()" sizes="100vw" class="size-full on-plate" />
      }
    </dialog>
  `,
})
export class Gallery {
  readonly pictures = input.required<readonly PictureSource[]>();
  readonly name = input.required<string>();
  readonly label = input.required<string>();
  readonly pictureLabel = input.required<(number: number) => string>();
  readonly enlargeLabel = input.required<(number: number) => string>();
  readonly closeLabel = input.required<string>();

  private readonly strip = viewChild.required<ElementRef<HTMLElement>>('strip');
  private readonly large = viewChild.required<ElementRef<HTMLDialogElement>>('large');
  protected readonly selected = linkedSignal({ source: this.pictures, computation: () => 0 });
  protected readonly isLarge = linkedSignal({ source: this.pictures, computation: () => false });

  protected show(index: number): void {
    this.strip().nativeElement.children[index]?.scrollIntoView({
      block: 'nearest',
      inline: 'center',
    });
  }

  /** From right to left, the distance is negative. */
  protected note(): void {
    const { scrollLeft, clientWidth } = this.strip().nativeElement;
    this.selected.set(Math.round(Math.abs(scrollLeft) / clientWidth));
  }

  protected enlarge(): void {
    this.isLarge.set(true);
    this.large().nativeElement.showModal();
  }
}

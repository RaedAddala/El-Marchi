import { Component, computed, input, linkedSignal } from '@angular/core';
import { Picture, type PictureSource } from './picture';

@Component({
  selector: 'app-gallery',
  imports: [Picture],
  template: `
    <div class="aspect-[4/5] rounded-t-arch bg-plate-sky px-[12%] pt-[22%] pb-[6%]">
      @if (shown(); as picture) {
        <app-picture
          [source]="picture"
          [alt]="name()"
          sizes="(min-width: 70rem) 34rem, (min-width: 52rem) 45vw, 90vw"
          [priority]="true"
          class="size-full on-plate"
        />
      }
    </div>
    @if (pictures().length > 1) {
      <ul class="flex flex-wrap gap-2 pt-3" [attr.aria-label]="label()">
        @for (picture of pictures(); track $index) {
          <li>
            <button
              type="button"
              [attr.aria-label]="pictureLabel()($index + 1)"
              [attr.aria-pressed]="$index === selected()"
              (click)="selected.set($index)"
              class="block size-18 rounded-control border-2 border-transparent bg-plate-sky p-1.5 aria-pressed:border-action"
            >
              <app-picture [source]="picture" alt="" sizes="4rem" class="size-full on-plate" />
            </button>
          </li>
        }
      </ul>
    }
  `,
})
export class Gallery {
  readonly pictures = input.required<readonly PictureSource[]>();
  readonly name = input.required<string>();
  readonly label = input.required<string>();
  readonly pictureLabel = input.required<(number: number) => string>();

  protected readonly selected = linkedSignal({ source: this.pictures, computation: () => 0 });
  protected readonly shown = computed(() => this.pictures()[this.selected()]);
}

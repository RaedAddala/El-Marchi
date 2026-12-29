import { Component, computed, input } from '@angular/core';
import { Picture, type PictureSource } from './picture';

const PLATES = ['bg-plate-sky', 'bg-plate-straw', 'bg-plate-petal', 'bg-plate-mint'] as const;

@Component({
  selector: 'app-thumb',
  imports: [Picture],
  host: { class: 'block rounded-control', '[class]': 'colour()' },
  template: `
    @if (image(); as source) {
      <app-picture
        [source]="source"
        [alt]="alt()"
        [sizes]="sizes()"
        [priority]="priority()"
        class="on-plate size-full"
      />
    }
  `,
})
export class Thumb {
  readonly plate = input.required<string>();
  readonly image = input.required<PictureSource | null | undefined>();
  readonly sizes = input.required<string>();
  readonly alt = input('');
  readonly priority = input(false);

  protected readonly colour = computed(() => {
    const sum = Array.from(this.plate()).reduce(
      (total, character) => total + (character.codePointAt(0) ?? 0),
      0,
    );
    return PLATES[sum % PLATES.length];
  });
}

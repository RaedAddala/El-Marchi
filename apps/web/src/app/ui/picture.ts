import { IMAGE_LOADER, NgOptimizedImage, type ImageLoaderConfig } from '@angular/common';
import { Component, computed, input } from '@angular/core';

export interface PictureSource {
  readonly variants: readonly { readonly width: number; readonly url: string }[];
}

function fileFor({ width = Infinity, loaderParams }: ImageLoaderConfig): string {
  const { variants } = loaderParams as Pick<PictureSource, 'variants'>;
  return (variants.find((variant) => variant.width >= width) ?? variants.at(-1))?.url ?? '';
}

@Component({
  selector: 'app-picture',
  imports: [NgOptimizedImage],
  providers: [{ provide: IMAGE_LOADER, useValue: fileFor }],
  host: { class: 'relative block' },
  template: `
    <!-- The image directive takes its address once: another picture is another element. -->
    @for (url of widest(); track url) {
      <img
        [ngSrc]="url"
        [ngSrcset]="widths()"
        [sizes]="sizes()"
        fill
        [loaderParams]="{ variants: source().variants }"
        [priority]="priority()"
        [alt]="alt()"
        class="object-contain"
      />
    }
  `,
})
export class Picture {
  readonly source = input.required<PictureSource>();
  /** Empty for a picture that only repeats what the text beside it says. */
  readonly alt = input.required<string>();
  readonly sizes = input.required<string>();
  readonly priority = input(false);

  protected readonly widest = computed(() =>
    this.source()
      .variants.slice(-1)
      .map(({ url }) => url),
  );
  protected readonly widths = computed(() =>
    this.source()
      .variants.map(({ width }) => `${width}w`)
      .join(', '),
  );
}

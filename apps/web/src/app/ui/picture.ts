import { Component, computed, input } from '@angular/core';

export interface PictureSource {
  readonly variants: readonly {
    readonly width: number;
    readonly url: string;
    readonly avifUrl?: string | null;
  }[];
}

@Component({
  selector: 'app-picture',
  host: { class: 'relative block' },
  template: `
    <picture>
      @if (avif(); as files) {
        <source type="image/avif" [attr.srcset]="files" [attr.sizes]="room()" />
      }
      <img
        [attr.loading]="priority() ? 'eager' : 'lazy'"
        [attr.fetchpriority]="priority() ? 'high' : 'auto'"
        decoding="async"
        [attr.sizes]="room()"
        [attr.srcset]="webp()"
        [attr.src]="source().variants.at(-1)?.url"
        [alt]="alt()"
        class="absolute inset-0 size-full object-contain"
      />
    </picture>
  `,
})
export class Picture {
  readonly source = input.required<PictureSource>();
  /** Empty for a picture that only repeats what the text beside it says. */
  readonly alt = input.required<string>();
  readonly sizes = input.required<string>();
  readonly priority = input(false);

  /** For a picture that waits until it is near, the browser knows its size by itself. */
  protected readonly room = computed(() => (this.priority() ? '' : 'auto, ') + this.sizes());
  protected readonly webp = computed(() =>
    this.source()
      .variants.map(({ url, width }) => `${url} ${width}w`)
      .join(', '),
  );
  protected readonly avif = computed(() => {
    const { variants } = this.source();
    const files = variants.flatMap(({ avifUrl, width }) => (avifUrl ? `${avifUrl} ${width}w` : []));
    return files.length === variants.length ? files.join(', ') : '';
  });
}

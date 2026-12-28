import { Component, inject, input, output, signal } from '@angular/core';
import {
  ACCEPTED_IMAGE_TYPES,
  MAX_PRODUCT_IMAGES,
  type Product,
  productImageSchema,
  productSchema,
} from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { Api } from '../../core/api/api';
import { Icon } from '../../ui/icon';
import { Picture } from '../../ui/picture';
import { plateFor } from '../../ui/plates';
import { Skeleton } from '../../ui/skeleton';
import { injectActing } from './act';

/** Each change takes effect at once: the rest of the form need not be saved for it. */
@Component({
  selector: 'app-product-images',
  imports: [Icon, Picture, Skeleton, TranslocoPipe],
  template: `
    <h2 class="pb-3 text-lg">{{ 'manage.images.title' | transloco }}</h2>
    <ul class="grid grid-cols-2 gap-4 pb-5 empty:hidden">
      @for (image of product().images; track image.id) {
        <li>
          <div class="aspect-square rounded-control p-3" [class]="plateFor(product().id)">
            <app-picture
              [source]="image"
              [alt]="'manage.images.name' | transloco: { number: $index + 1 }"
              sizes="10rem"
              class="on-plate size-full"
            />
          </div>
          <div class="flex justify-between">
            <button
              type="button"
              [disabled]="$first"
              [attr.aria-label]="'manage.images.earlier' | transloco: { number: $index + 1 }"
              (click)="move($index, $index - 1)"
              class="grid size-11 place-items-center rounded-control hover:bg-tint disabled:invisible"
            >
              <app-icon name="chevron" class="size-5 -scale-x-100 rtl:scale-x-100" />
            </button>
            <button
              type="button"
              [attr.aria-label]="'manage.images.remove' | transloco: { number: $index + 1 }"
              (click)="remove(image.id)"
              class="grid size-11 place-items-center rounded-control text-danger hover:bg-danger-tint"
            >
              <app-icon name="close" class="size-5" />
            </button>
            <button
              type="button"
              [disabled]="$last"
              [attr.aria-label]="'manage.images.later_' | transloco: { number: $index + 1 }"
              (click)="move($index, $index + 1)"
              class="grid size-11 place-items-center rounded-control hover:bg-tint disabled:invisible"
            >
              <app-icon name="chevron" class="size-5 rtl:-scale-x-100" />
            </button>
          </div>
        </li>
      }
      @for (one of waiting(); track $index) {
        <li><app-skeleton class="aspect-square" /></li>
      }
    </ul>
    @if (product().images.length < most) {
      <label>
        <span class="mb-1.5 block text-note font-medium">{{
          'manage.images.add' | transloco
        }}</span>
        <input
          #files
          type="file"
          multiple
          [accept]="accepted"
          (change)="add(files)"
          class="block w-full text-sm file:me-3 file:min-h-11 file:rounded-control file:border-[1.5px] file:border-solid file:border-action file:bg-transparent file:px-4 file:font-semibold file:text-action"
        />
      </label>
    }
    <p class="pt-2 text-sm text-quiet">{{ 'manage.images.hint' | transloco: { count: most } }}</p>
  `,
})
export class ProductImages {
  readonly product = input.required<Product>();
  readonly changed = output();
  private readonly api = inject(Api);
  private readonly acting = injectActing();
  protected readonly plateFor = plateFor;
  protected readonly most = MAX_PRODUCT_IMAGES;
  protected readonly accepted = ACCEPTED_IMAGE_TYPES.join(',');
  protected readonly waiting = signal<readonly File[]>([]);

  protected async add(input: HTMLInputElement): Promise<void> {
    const files = Array.from(input.files ?? []);
    input.value = '';
    this.waiting.set(files);
    await this.acting.run(async () => {
      try {
        for (const file of files) {
          const body = new FormData();
          body.set('file', file);
          await this.api.send(
            'POST',
            `/products/${this.product().id}/images`,
            body,
            productImageSchema,
          );
        }
      } finally {
        this.changed.emit();
      }
    }, 'manage.images.added');
    this.waiting.set([]);
  }

  protected async move(from: number, to: number): Promise<void> {
    const imageIds = this.product().images.map(({ id }) => id);
    imageIds.splice(to, 0, ...imageIds.splice(from, 1));
    await this.change(() =>
      this.api.send(
        'POST',
        `/products/${this.product().id}/order-images`,
        { imageIds },
        productSchema,
      ),
    );
  }

  protected async remove(id: string): Promise<void> {
    await this.change(() => this.api.run('DELETE', `/products/${this.product().id}/images/${id}`));
  }

  private async change(work: () => Promise<unknown>): Promise<void> {
    await this.acting.run(work);
    this.changed.emit();
  }
}

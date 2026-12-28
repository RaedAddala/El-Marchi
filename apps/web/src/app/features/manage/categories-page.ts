import { Component, computed, inject, signal } from '@angular/core';
import { type CategoryNode, categoryTreeSchema } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { Api, apiResource } from '../../core/api/api';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Icon } from '../../ui/icon';
import { Notice } from '../../ui/notice';
import { Skeleton } from '../../ui/skeleton';
import { injectActing } from './act';
import { CategoryForm } from './category-form';

interface Shelf {
  readonly parentId: string | null;
  readonly items: readonly CategoryNode[];
}

@Component({
  selector: 'app-categories-page',
  imports: [Button, CategoryForm, Dialog, Icon, Notice, Skeleton, TranslocoPipe],
  template: `
    <div class="flex max-w-3xl flex-wrap items-center justify-between gap-3 pb-6">
      <h1 class="text-section">{{ 'manage.pages.categories' | transloco }}</h1>
      <button appButton type="button" (click)="open('new')">
        {{ 'manage.categories.add' | transloco }}
      </button>
    </div>
    @if (tree.error()) {
      <app-notice kind="danger">{{ 'problems.unknown' | transloco }}</app-notice>
    } @else if (tree.value()) {
      <ul class="max-w-3xl border-t border-line">
        @for (row of rows(); track row.category.id) {
          <li
            class="flex items-center gap-1 border-b border-line py-1"
            [class.ps-8]="row.shelf.parentId !== null"
          >
            <bdi class="grow" [class.font-semibold]="row.shelf.parentId === null">{{
              row.category.name
            }}</bdi>
            <button
              type="button"
              [disabled]="row.index === 0"
              [attr.aria-label]="'manage.categories.up' | transloco: { name: row.category.name }"
              (click)="move(row.shelf, row.index, row.index - 1)"
              class="grid size-11 place-items-center rounded-control hover:bg-tint disabled:invisible"
            >
              <app-icon name="down" class="size-5 -scale-y-100" />
            </button>
            <button
              type="button"
              [disabled]="row.index === row.shelf.items.length - 1"
              [attr.aria-label]="'manage.categories.down' | transloco: { name: row.category.name }"
              (click)="move(row.shelf, row.index, row.index + 1)"
              class="grid size-11 place-items-center rounded-control hover:bg-tint disabled:invisible"
            >
              <app-icon name="down" class="size-5" />
            </button>
            <button
              appButton="quiet"
              type="button"
              [attr.aria-label]="'manage.categories.edit' | transloco: { name: row.category.name }"
              (click)="open(row.category.id)"
            >
              {{ 'address.edit' | transloco }}
            </button>
          </li>
        }
      </ul>
    } @else {
      <app-skeleton class="h-96 max-w-3xl" />
    }
    <app-dialog
      [open]="editing() !== ''"
      (openChange)="$event || open('')"
      [heading]="
        (editing() === 'new' ? 'manage.categories.add' : 'manage.categories.change') | transloco
      "
      [closeLabel]="'common.close' | transloco"
    >
      <app-category-form [id]="editing()" [departments]="top().items" (done)="finish()" />
    </app-dialog>
  `,
})
export class CategoriesPage {
  private readonly api = inject(Api);
  private readonly acting = injectActing();
  /** The id of a category, or `new`. */
  protected readonly editing = signal('');
  protected readonly tree = apiResource(
    categoryTreeSchema,
    () => ({ path: '/categories', cache: 'no-cache' }),
    { sameWhile: () => true },
  );
  protected readonly top = computed(() => this.shelfOf(null));
  protected readonly rows = computed(() =>
    this.top().items.flatMap((department, index) => {
      const shelf = this.shelfOf(department.id);
      return [
        { category: department, shelf: this.top(), index },
        ...shelf.items.map((category, place) => ({ category, shelf, index: place })),
      ];
    }),
  );

  protected open(id: string): void {
    this.editing.set(id);
  }

  protected finish(): void {
    this.open('');
    this.tree.reload();
  }

  protected async move({ parentId, items }: Shelf, from: number, to: number): Promise<void> {
    const ids = items.map(({ id }) => id);
    ids.splice(to, 0, ...ids.splice(from, 1));
    await this.acting.run(() => this.api.run('POST', '/categories/order', { parentId, ids }));
    this.tree.reload();
  }

  private shelfOf(parentId: string | null): Shelf {
    const all = this.tree.value()?.items ?? [];
    return { parentId, items: all.filter((category) => category.parentId === parentId) };
  }
}

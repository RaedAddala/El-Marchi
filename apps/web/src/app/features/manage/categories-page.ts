import { Component, computed, inject, signal } from '@angular/core';
import type { CategoryNode } from '@el-marchi/contracts';
import { TranslocoPipe } from '@jsverse/transloco';
import { Api } from '../../core/api/api';
import { Categories } from '../../core/categories';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Icon } from '../../ui/icon';
import { Notice } from '../../ui/notice';
import { injectActing } from '../../core/act';
import { CategoryForm } from './category-form';
import { moved } from './moved';

interface Shelf {
  readonly parentId: string | null;
  readonly items: readonly CategoryNode[];
}

@Component({
  selector: 'app-categories-page',
  imports: [Button, CategoryForm, Dialog, Icon, Notice, TranslocoPipe],
  template: `
    <div class="flex max-w-3xl flex-wrap items-center justify-between gap-3 pb-6">
      <h1 class="text-section">{{ 'manage.pages.categories' | transloco }}</h1>
      <button appButton type="button" (click)="open('new')">
        {{ 'manage.categories.add' | transloco }}
      </button>
    </div>
    @if (tree.problemText(); as text) {
      <app-notice kind="danger">{{ text }}</app-notice>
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
              class="icon-button disabled:invisible"
            >
              <app-icon name="down" class="size-5 -scale-y-100" />
            </button>
            <button
              type="button"
              [disabled]="row.index === row.shelf.items.length - 1"
              [attr.aria-label]="'manage.categories.down' | transloco: { name: row.category.name }"
              (click)="move(row.shelf, row.index, row.index + 1)"
              class="icon-button disabled:invisible"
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
      <div class="skeleton h-96 max-w-3xl"></div>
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
export default class CategoriesPage {
  private readonly api = inject(Api);
  private readonly acting = injectActing();
  protected readonly editing = signal('');
  private readonly categories = inject(Categories);
  protected readonly tree = this.categories.tree;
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

  constructor() {
    this.categories.refresh();
  }

  protected finish(): void {
    this.open('');
    this.categories.refresh();
  }

  protected async move({ parentId, items }: Shelf, from: number, to: number): Promise<void> {
    const ids = moved(
      items.map(({ id }) => id),
      from,
      to,
    );
    await this.acting.run(() => this.api.run('POST', '/categories/order', { parentId, ids }));
    this.categories.refresh();
  }

  private shelfOf(parentId: string | null): Shelf {
    const items = this.categories.all().filter((category) => category.parentId === parentId);
    return { parentId, items };
  }
}

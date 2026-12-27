import { computed, Service } from '@angular/core';
import { type CategoryNode, categoryTreeSchema } from '@el-marchi/contracts';
import { apiResource } from './api/api';

@Service()
export class Categories {
  private readonly tree = apiResource(categoryTreeSchema, () => ({ path: '/categories' }), {
    sameWhile: () => true,
  });

  readonly all = computed(() => this.tree.value()?.items ?? []);
  readonly departments = computed(() => this.all().filter(({ parentId }) => parentId === null));

  within(parent: CategoryNode): CategoryNode[] {
    return this.all().filter(({ parentId }) => parentId === parent.id);
  }

  bySlug(slug: string): CategoryNode | undefined {
    return this.all().find((category) => category.slug === slug);
  }
}

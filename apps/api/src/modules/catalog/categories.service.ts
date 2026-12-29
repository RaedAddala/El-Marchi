import {
  CATALOG_PROBLEM_CODES,
  PROBLEM_CODES,
  type Category,
  type CategoryTree,
  type CreateCategory,
  type Created,
  type OrderCategories,
  type UpdateCategory,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import { InjectConfig, type Config } from '../../platform/config/config.js';
import { Db } from '../../platform/db/db.js';
import { databaseFailure, PG_ERROR } from '../../platform/db/errors.js';
import { notFound, ProblemException, refused } from '../../platform/http/problem.js';
import { CatalogCache } from './catalog.cache.js';
import {
  deleteCategoryAt,
  findCategory,
  hasSubcategories,
  insertCategory,
  lockTree,
  orderCategories,
  replaceNames,
  selectCategoryNodes,
  selectChildren,
  selectNames,
  updateCategoryAt,
} from './categories.queries.js';
import { ImagesService } from './images.service.js';
import { requireLocales } from './locales.js';
import { areSameIds } from './same-ids.js';

@Injectable()
export class CategoriesService {
  constructor(
    private readonly db: Db,
    private readonly cache: CatalogCache,
    private readonly images: ImagesService,
    @InjectConfig() private readonly config: Config,
  ) {}

  async tree(locale: string): Promise<CategoryTree> {
    return this.cache.read(`categories ${locale}`, async () => {
      const rows = await selectCategoryNodes(this.db.tx, {
        requested: locale,
        fallback: this.config.store.defaultLocale,
      });
      return {
        items: rows.map(({ picture, ...row }) => ({
          ...row,
          image: this.images.describe(picture),
        })),
      };
    });
  }

  async read(id: string): Promise<Category> {
    const found = await findCategory(this.db.tx, id, 'id', 'parentId', 'slug', 'version');
    if (!found) throw notFound();
    return { ...found, names: await selectNames(this.db.tx, id) };
  }

  async create({ names, ...category }: CreateCategory): Promise<Created> {
    requireLocales(this.config, 'names', names);
    return this.cache.change(async () => {
      await lockTree(this.db.tx);
      if (category.parentId !== null) await this.requireTopLevel(category.parentId);
      const id = await insertCategory(this.db.tx, category, names);
      if (id === undefined) throw refused(CATALOG_PROBLEM_CODES.slugTaken);
      return { id };
    });
  }

  async update(id: string, change: UpdateCategory, version: number): Promise<void> {
    const { names, ...fields } = change;
    const { parentId } = fields;
    if (names) requireLocales(this.config, 'names', names);
    await this.cache.change(async () => {
      await lockTree(this.db.tx);
      await this.requireOne(id);
      if (typeof parentId === 'string') {
        if (parentId === id || (await hasSubcategories(this.db.tx, id))) {
          throw refused(CATALOG_PROBLEM_CODES.invalidParent);
        }
        await this.requireTopLevel(parentId);
      }
      if (!(await this.attempt(() => updateCategoryAt(this.db.tx, id, version, fields)))) {
        throw new ProblemException(412, PROBLEM_CODES.preconditionFailed);
      }
      if (names) await replaceNames(this.db.tx, id, names);
    });
  }

  async order({ parentId, ids }: OrderCategories): Promise<void> {
    await this.cache.change(async () => {
      await lockTree(this.db.tx);
      const existing = await selectChildren(this.db.tx, parentId);
      if (!areSameIds(ids, existing)) throw refused(CATALOG_PROBLEM_CODES.categoriesDiffer);
      await orderCategories(this.db.tx, ids);
    });
  }

  async delete(id: string, version: number): Promise<void> {
    await this.cache.change(async () => {
      await lockTree(this.db.tx);
      await this.requireOne(id);
      if (!(await this.attempt(() => deleteCategoryAt(this.db.tx, id, version)))) {
        throw new ProblemException(412, PROBLEM_CODES.preconditionFailed);
      }
    });
  }

  private async requireOne(id: string): Promise<void> {
    if (!(await findCategory(this.db.tx, id, 'id'))) throw notFound();
  }

  private async requireTopLevel(id: string): Promise<void> {
    const parent = await findCategory(this.db.tx, id, 'parentId');
    if (!parent) throw refused(CATALOG_PROBLEM_CODES.unknownCategory);
    if (parent.parentId !== null) throw refused(CATALOG_PROBLEM_CODES.invalidParent);
  }

  private async attempt<Result>(work: () => Promise<Result>): Promise<Result> {
    try {
      return await work();
    } catch (error) {
      const code = databaseFailure(error)?.code;
      if (code === PG_ERROR.uniqueViolation) throw refused(CATALOG_PROBLEM_CODES.slugTaken);
      if (code === PG_ERROR.restrictViolation || code === PG_ERROR.foreignKeyViolation) {
        throw refused(CATALOG_PROBLEM_CODES.categoryInUse);
      }
      throw error;
    }
  }
}

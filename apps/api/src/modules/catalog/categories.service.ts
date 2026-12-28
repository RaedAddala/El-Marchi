import {
  CATALOG_PROBLEM_CODES,
  PROBLEM_CODES,
  type Category,
  type CategoryTree,
  type CreateCategory,
  type OrderCategories,
  type UpdateCategory,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import { InjectConfig, type Config } from '../../platform/config/config.js';
import { Db } from '../../platform/db/db.js';
import { databaseFailure, PG_ERROR } from '../../platform/db/errors.js';
import { ProblemException } from '../../platform/http/problem.js';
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
  type CategoryRow,
} from './categories.queries.js';
import { ImagesService } from './images.service.js';
import { requireLocales } from './locales.js';

const refused = (code: string): ProblemException => new ProblemException(409, code);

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
    const found = await this.find(id);
    return {
      id: found.id,
      parentId: found.parentId,
      slug: found.slug,
      position: found.position,
      names: await selectNames(this.db.tx, id),
      version: found.version,
      createdAt: found.createdAt.toISOString(),
      updatedAt: found.updatedAt.toISOString(),
    };
  }

  async create({ names, ...category }: CreateCategory): Promise<Category> {
    requireLocales(this.config, 'names', names);
    return this.cache.change(async () => {
      await lockTree(this.db.tx);
      if (category.parentId !== null) await this.requireTopLevel(category.parentId);
      const id = await insertCategory(this.db.tx, category, names);
      if (id === undefined) throw refused(CATALOG_PROBLEM_CODES.slugTaken);
      return this.read(id);
    });
  }

  async update(id: string, change: UpdateCategory, version: number): Promise<Category> {
    const { names, ...fields } = change;
    const { parentId } = fields;
    if (names) requireLocales(this.config, 'names', names);
    return this.cache.change(async () => {
      await lockTree(this.db.tx);
      await this.find(id);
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
      return this.read(id);
    });
  }

  async order({ parentId, ids }: OrderCategories): Promise<void> {
    await this.cache.change(async () => {
      await lockTree(this.db.tx);
      const existing = await selectChildren(this.db.tx, parentId);
      const wanted = new Set(ids);
      const isSame =
        wanted.size === ids.length &&
        existing.length === ids.length &&
        existing.every((id) => wanted.has(id));
      if (!isSame) throw refused(CATALOG_PROBLEM_CODES.categoriesDiffer);
      await orderCategories(this.db.tx, ids);
    });
  }

  async delete(id: string, version: number): Promise<void> {
    await this.cache.change(async () => {
      await this.find(id);
      if (!(await this.attempt(() => deleteCategoryAt(this.db.tx, id, version)))) {
        throw new ProblemException(412, PROBLEM_CODES.preconditionFailed);
      }
    });
  }

  private async find(id: string): Promise<CategoryRow> {
    const found = await findCategory(this.db.tx, id);
    if (!found) throw new ProblemException(404, PROBLEM_CODES.notFound);
    return found;
  }

  private async requireTopLevel(id: string): Promise<void> {
    const parent = await findCategory(this.db.tx, id);
    if (!parent) throw refused(CATALOG_PROBLEM_CODES.unknownCategory);
    if (parent.parentId !== null) throw refused(CATALOG_PROBLEM_CODES.invalidParent);
  }

  /** The database decides what is taken and what is in use, so that nothing can come in between. */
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

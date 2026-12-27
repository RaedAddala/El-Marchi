import {
  CATALOG_PROBLEM_CODES,
  IDENTITY_PROBLEM_CODES,
  isStaff,
  next,
  PROBLEM_CODES,
  PRODUCT_TRANSITIONS,
  type CreateProduct,
  type ListManagedProductsQuery,
  type ListProductsQuery,
  type ManagedProduct,
  type Page,
  type Product,
  type ProductAction,
  type ProductDetail,
  type ProductSummary,
  type RelatedProducts,
  type UpdateProduct,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import type { CurrentUser } from '../../platform/auth/current-user.js';
import { InjectConfig, type Config } from '../../platform/config/config.js';
import { Db } from '../../platform/db/db.js';
import { databaseFailure, PG_ERROR } from '../../platform/db/errors.js';
import { toPage } from '../../platform/db/listing.js';
import { ProblemException } from '../../platform/http/problem.js';
import { selectCategoryPath, type Languages } from './categories.queries.js';
import { ImagesService } from './images.service.js';
import { requireLocales } from './locales.js';
import {
  findManaged,
  findOnSaleBySlug,
  findShopOf,
  insertProduct,
  moveProduct,
  replaceTranslations,
  selectManagedPage,
  selectProductPage,
  selectRelated,
  selectTranslations,
  updateProductAt,
  type ProductTranslation,
  type SummaryRow,
} from './products.queries.js';
import { slugsFor } from './slugs.js';

const RELATED = 8;

const notFound = (): ProblemException => new ProblemException(404, PROBLEM_CODES.notFound);
const refused = (code: string): ProblemException => new ProblemException(409, code);

@Injectable()
export class ProductsService {
  constructor(
    private readonly db: Db,
    private readonly images: ImagesService,
    @InjectConfig() private readonly config: Config,
  ) {}

  async list(query: ListProductsQuery, locale: string): Promise<Page<ProductSummary>> {
    const { rows, total } = await selectProductPage(this.db.tx, query, this.languages(locale));
    return toPage(await this.toSummaries(rows), total, query);
  }

  async readBySlug(slug: string, locale: string): Promise<ProductDetail> {
    const languages = this.languages(locale);
    const row = await findOnSaleBySlug(this.db.tx, slug, languages);
    if (!row) throw notFound();
    return {
      ...toOffer(row),
      description: row.description,
      stock: row.stock,
      images: await this.images.of(row.id),
      categories: await selectCategoryPath(this.db.tx, row.categoryId, languages),
    };
  }

  async related(id: string, locale: string): Promise<RelatedProducts> {
    const rows = await selectRelated(this.db.tx, id, RELATED, this.languages(locale));
    if (!rows) throw notFound();
    return { items: await this.toSummaries(rows) };
  }

  async listManaged(
    query: ListManagedProductsQuery,
    worker: CurrentUser,
  ): Promise<Page<ManagedProduct>> {
    const { rows, total } = await selectManagedPage(this.db.tx, query, worker);
    const images = await this.images.firstOf(rows.map(({ id }) => id));
    const items = rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      status: row.status,
      name: row.name,
      price: { amount: row.priceMinor, currency: row.currency },
      stock: row.stock,
      featured: row.featured,
      updatedAt: row.updatedAt.toISOString(),
      image: images.get(row.id) ?? null,
      seller: row.seller,
    }));
    return toPage(items, total, query);
  }

  async read(id: string, worker: CurrentUser): Promise<Product> {
    const row = await findManaged(this.db.tx, id, worker);
    if (!row) throw notFound();
    return {
      id: row.id,
      slug: row.slug,
      status: row.status,
      sellerId: row.sellerId,
      categoryId: row.categoryId,
      name: row.name,
      description: row.description,
      sourceLocale: row.sourceLocale,
      translations: await selectTranslations(this.db.tx, id),
      brand: row.brand,
      price: { amount: row.priceMinor, currency: row.currency },
      stock: row.stock,
      featured: row.featured,
      images: await this.images.of(id),
      version: row.version,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async create(body: CreateProduct, worker: CurrentUser): Promise<Product> {
    this.requireMaySell(worker);
    const { translations, price, slug, sellerId: _sellerId, ...fields } = body;
    this.requireTexts(fields.sourceLocale, translations);
    const sellerId = await this.shopFor(body, worker);
    const product = {
      ...fields,
      sellerId,
      priceMinor: price,
      currency: this.config.store.currency,
    };
    return this.db.transaction(async () => {
      const id = await this.insert(product, slug);
      await replaceTranslations(this.db.tx, id, translations);
      return this.read(id, worker);
    });
  }

  async update(
    id: string,
    change: UpdateProduct,
    version: number,
    worker: CurrentUser,
  ): Promise<Product> {
    const { translations, price, ...fields } = change;
    // A seller would always put their own forward.
    if (change.featured !== undefined && !isStaff(worker.roles)) {
      throw new ProblemException(403, PROBLEM_CODES.forbidden);
    }
    return this.db.transaction(async () => {
      const row = await findManaged(this.db.tx, id, worker);
      if (!row) throw notFound();
      // Checked together, also when only one of them changes: the original is never its own translation.
      const texts = translations ?? (await selectTranslations(this.db.tx, id));
      this.requireTexts(fields.sourceLocale ?? row.sourceLocale, texts);

      const changed = await this.attempt(() =>
        updateProductAt(this.db.tx, id, version, {
          ...fields,
          priceMinor: price,
        }),
      );
      if (!changed) throw new ProblemException(412, PROBLEM_CODES.preconditionFailed);
      if (translations) await replaceTranslations(this.db.tx, id, translations);
      return this.read(id, worker);
    });
  }

  async act(id: string, action: ProductAction, worker: CurrentUser): Promise<Product> {
    if (action === 'publish') this.requireMaySell(worker);
    return this.db.transaction(async () => {
      const row = await findManaged(this.db.tx, id, worker, { hold: true });
      if (!row) throw notFound();
      const to = next(PRODUCT_TRANSITIONS, row.status, action);
      if (to === undefined || !(await moveProduct(this.db.tx, id, row.status, to))) {
        throw refused(CATALOG_PROBLEM_CODES.invalidTransition);
      }
      return this.read(id, worker);
    });
  }

  private languages(requested: string): Languages {
    return { requested, fallback: this.config.store.defaultLocale };
  }

  private async toSummaries(rows: readonly SummaryRow[]): Promise<ProductSummary[]> {
    const images = await this.images.firstOf(rows.map(({ id }) => id));
    return rows.map((row) => ({ ...toOffer(row), image: images.get(row.id) ?? null }));
  }

  private requireMaySell(worker: CurrentUser): void {
    if (isStaff(worker.roles) || worker.emailVerified) return;
    throw new ProblemException(403, IDENTITY_PROBLEM_CODES.emailNotVerified);
  }

  private async shopFor({ sellerId }: CreateProduct, worker: CurrentUser): Promise<string> {
    if (isStaff(worker.roles) && sellerId !== undefined) return sellerId;
    const own = await findShopOf(this.db.tx, worker.id);
    if (own === undefined) throw refused(CATALOG_PROBLEM_CODES.noShop);
    if (sellerId !== undefined && sellerId !== own) {
      throw refused(CATALOG_PROBLEM_CODES.unknownSeller);
    }
    return own;
  }

  private requireTexts(sourceLocale: string, translations: readonly ProductTranslation[]): void {
    requireLocales(this.config, 'translations', translations);
    const isKnown = this.config.store.locales.includes(sourceLocale);
    if (isKnown && translations.every(({ locale }) => locale !== sourceLocale)) return;
    throw new ProblemException(400, PROBLEM_CODES.validationFailed, {
      errors: [{ path: 'sourceLocale', in: 'body', code: 'invalid_value' }],
    });
  }

  private async insert(
    product: Omit<Parameters<typeof insertProduct>[1], 'slug'>,
    slug: string | undefined,
  ): Promise<string> {
    const candidates = slug === undefined ? slugsFor(product.name) : [slug];
    for (const candidate of candidates) {
      // eslint-disable-next-line no-await-in-loop -- the next one is only tried when this one is taken
      const id = await this.attempt(() =>
        insertProduct(this.db.tx, { ...product, slug: candidate }),
      );
      if (id !== undefined) return id;
    }
    throw refused(CATALOG_PROBLEM_CODES.slugTaken);
  }

  /** The database decides what is taken and what exists, so that nothing can come in between. */
  private async attempt<Result>(work: () => Promise<Result>): Promise<Result> {
    try {
      return await work();
    } catch (error) {
      const failure = databaseFailure(error);
      if (failure?.code === PG_ERROR.uniqueViolation) {
        throw refused(CATALOG_PROBLEM_CODES.slugTaken);
      }
      if (failure?.code === PG_ERROR.foreignKeyViolation) {
        const isSeller = failure.constraint?.includes('seller') ?? false;
        throw refused(
          isSeller ? CATALOG_PROBLEM_CODES.unknownSeller : CATALOG_PROBLEM_CODES.unknownCategory,
        );
      }
      throw error;
    }
  }
}

const toOffer = (row: SummaryRow): Omit<ProductSummary, 'image'> => ({
  id: row.id,
  slug: row.slug,
  name: row.name,
  locale: row.locale,
  brand: row.brand,
  price: { amount: row.priceMinor, currency: row.currency },
  inStock: row.stock > 0,
  seller: row.seller,
});

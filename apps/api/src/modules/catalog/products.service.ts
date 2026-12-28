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
  type Suggestions,
  type UpdateProduct,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import type { CurrentUser } from '../../platform/auth/current-user.js';
import { InjectConfig, type Config } from '../../platform/config/config.js';
import { Db } from '../../platform/db/db.js';
import { databaseFailure, PG_ERROR } from '../../platform/db/errors.js';
import { toPage } from '../../platform/db/listing.js';
import { ProblemException } from '../../platform/http/problem.js';
import { CatalogCache } from './catalog.cache.js';
import { selectCategoriesNamed, selectCategoryPath, type Languages } from './categories.queries.js';
import { ImagesService } from './images.service.js';
import { requireLocales } from './locales.js';
import {
  changeStock,
  checkManaged,
  findManaged,
  findOnSaleBySlug,
  findShopOf,
  holdProducts,
  insertProduct,
  moveProduct,
  replaceTranslations,
  selectManagedPage,
  selectOffers,
  selectProductPage,
  selectRelated,
  selectSlugPage,
  selectTranslations,
  updateProductAt,
  type ProductRow,
  type ProductTranslation,
  type StockChange,
  type SummaryRow,
} from './products.queries.js';
import { slugsFor } from './slugs.js';

const RELATED = 8;
const SUGGESTED_PRODUCTS = 6;
const SUGGESTED_CATEGORIES = 2;
const SLUGS_IN_A_PAGE = 1000;

const notFound = (): ProblemException => new ProblemException(404, PROBLEM_CODES.notFound);
const refused = (code: string): ProblemException => new ProblemException(409, code);

export interface Offer {
  readonly product: ProductSummary & { readonly stock: number };
  readonly sellerId: string;
  readonly isAvailable: boolean;
}

@Injectable()
export class ProductsService {
  constructor(
    private readonly db: Db,
    private readonly cache: CatalogCache,
    private readonly images: ImagesService,
    @InjectConfig() private readonly config: Config,
  ) {}

  async list(query: ListProductsQuery, locale: string): Promise<Page<ProductSummary>> {
    const read = async () => {
      const { rows, ...count } = await selectProductPage(this.db.tx, query, this.languages(locale));
      return toPage(this.toSummaries(rows), count, query);
    };
    // The searches and the pages further on are too many different ones to be asked for twice.
    if (query.q !== undefined || query.page > 1) return read();
    return this.cache.read(`products ${locale} ${JSON.stringify(query)}`, read);
  }

  async readBySlug(slug: string, locale: string): Promise<ProductDetail> {
    const languages = this.languages(locale);
    const row = await findOnSaleBySlug(this.db.tx, slug, languages);
    if (!row) throw notFound();
    const [images, categories] = await Promise.all([
      this.images.of(row.id),
      selectCategoryPath(this.db.tx, row.categoryId, languages),
    ]);
    return { ...toOffer(row), description: row.description, stock: row.stock, images, categories };
  }

  /** For a cart, by id: with the price of this moment, and never from the cache. */
  async offers(ids: readonly string[], locale: string): Promise<ReadonlyMap<string, Offer>> {
    if (ids.length === 0) return new Map();
    const rows = await selectOffers(this.db.tx, ids, this.languages(locale));
    return new Map(
      rows.map((row) => {
        const image = this.images.describe(row.picture);
        const isAvailable = row.isOnSale && row.stock > 0;
        const product = { ...toOffer(row), image, stock: row.stock };
        return [row.id, { product, sellerId: row.sellerId, isAvailable }];
      }),
    );
  }

  /** Until the transaction ends, nobody else buys or edits them. */
  async hold(ids: readonly string[]): Promise<void> {
    await holdProducts(this.db.tx, ids);
  }

  async changeStock(changes: readonly StockChange[]): Promise<void> {
    await this.hold(changes.map(({ productId }) => productId));
    await changeStock(this.db.tx, changes);
  }

  async related(id: string, locale: string): Promise<RelatedProducts> {
    const rows = await selectRelated(this.db.tx, id, RELATED, this.languages(locale));
    if (!rows) throw notFound();
    return { items: this.toSummaries(rows) };
  }

  async suggest(q: string, locale: string): Promise<Suggestions> {
    const languages = this.languages(locale);
    const best = {
      q,
      sort: 'relevance',
      order: 'desc',
      page: 1,
      pageSize: SUGGESTED_PRODUCTS,
    } as const;
    const [{ rows }, categories] = await Promise.all([
      selectProductPage(this.db.tx, best, languages),
      selectCategoriesNamed(this.db.tx, q, SUGGESTED_CATEGORIES, languages),
    ]);
    return {
      products: rows.map(({ slug, name, picture }) => ({
        slug,
        name,
        image: this.images.describe(picture),
      })),
      categories,
    };
  }

  async slugs(page: number): Promise<Page<string>> {
    const query = { page, pageSize: SLUGS_IN_A_PAGE };
    const { rows, ...count } = await selectSlugPage(this.db.tx, query);
    return toPage(rows, count, query);
  }

  async listManaged(
    query: ListManagedProductsQuery,
    worker: CurrentUser,
  ): Promise<Page<ManagedProduct>> {
    const { rows, ...count } = await selectManagedPage(this.db.tx, query, worker);
    const items = rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      status: row.status,
      name: row.name,
      price: { amount: row.priceMinor, currency: row.currency },
      stock: row.stock,
      featured: row.featured,
      updatedAt: row.updatedAt.toISOString(),
      image: this.images.describe(row.picture),
      seller: row.seller,
    }));
    return toPage(items, count, query);
  }

  async read(id: string, worker: CurrentUser): Promise<Product> {
    const row = await findManaged(this.db.tx, id, worker);
    if (!row) throw notFound();
    return this.describe(row);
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
    return this.cache.change(async () => {
      const row = await this.insert(product, slug);
      await replaceTranslations(this.db.tx, row.id, translations);
      return this.describe(row);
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
    return this.cache.change(async () => {
      const row = await checkManaged(this.db.tx, id, worker);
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
      return this.describe(changed);
    });
  }

  async act(id: string, action: ProductAction, worker: CurrentUser): Promise<Product> {
    if (action === 'publish') this.requireMaySell(worker);
    return this.cache.change(async () => {
      const row = await checkManaged(this.db.tx, id, worker, { hold: true });
      if (!row) throw notFound();
      const to = next(PRODUCT_TRANSITIONS, row.status, action);
      const moved = to && (await moveProduct(this.db.tx, id, row.status, to));
      if (!moved) throw refused(CATALOG_PROBLEM_CODES.invalidTransition);
      return this.describe(moved);
    });
  }

  private languages(requested: string): Languages {
    return { requested, fallback: this.config.store.defaultLocale };
  }

  private toSummaries(rows: readonly SummaryRow[]): ProductSummary[] {
    return rows.map((row) => ({ ...toOffer(row), image: this.images.describe(row.picture) }));
  }

  private async describe(row: ProductRow): Promise<Product> {
    return {
      id: row.id,
      slug: row.slug,
      status: row.status,
      sellerId: row.sellerId,
      categoryId: row.categoryId,
      name: row.name,
      description: row.description,
      sourceLocale: row.sourceLocale,
      translations: await selectTranslations(this.db.tx, row.id),
      brand: row.brand,
      price: { amount: row.priceMinor, currency: row.currency },
      stock: row.stock,
      featured: row.featured,
      images: await this.images.of(row.id),
      version: row.version,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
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
  ): Promise<ProductRow> {
    const candidates = slug === undefined ? slugsFor(product.name, 'product') : [slug];
    for (const candidate of candidates) {
      // eslint-disable-next-line no-await-in-loop -- the next one is only tried when this one is taken
      const row = await this.attempt(() =>
        insertProduct(this.db.tx, { ...product, slug: candidate }),
      );
      if (row) return row;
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

const toOffer = (row: Omit<SummaryRow, 'picture'>): Omit<ProductSummary, 'image'> => ({
  id: row.id,
  slug: row.slug,
  name: row.name,
  locale: row.locale,
  brand: row.brand,
  price: { amount: row.priceMinor, currency: row.currency },
  inStock: row.stock > 0,
  seller: row.seller,
});

import {
  CATALOG_PROBLEM_CODES,
  IDENTITY_PROBLEM_CODES,
  isStaff,
  next,
  PROBLEM_CODES,
  PRODUCT_TRANSITIONS,
  type Created,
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
import { notFound, ProblemException, refused } from '../../platform/http/problem.js';
import { CatalogCache } from './catalog.cache.js';
import { selectCategoriesNamed, selectCategoryPath, type Languages } from './categories.queries.js';
import { ImagesService } from './images.service.js';
import { requireLocales } from './locales.js';
import {
  changeStock,
  findManaged,
  findOnSaleBySlug,
  holdProducts,
  insertProduct,
  moveProduct,
  replaceTranslations,
  selectCards,
  selectManagedPage,
  selectOffers,
  selectProductPage,
  selectRelated,
  selectShelf,
  selectSlugPage,
  selectSuggested,
  selectTranslations,
  STORED,
  updateProductAt,
  type ProductRow,
  type ShelfFields,
  type StockChange,
  type SummaryRow,
} from './products.queries.js';
import { findSellerIdOf } from './sellers.queries.js';
import { slugsFor } from './slugs.js';

const OFFERED = ['id', 'name', 'locale', 'priceMinor', 'currency', 'stock', 'isOnSale'] as const;

const RELATED = 8;
const SUGGESTED_PRODUCTS = 6;
const SUGGESTED_CATEGORIES = 2;
const SLUGS_IN_A_PAGE = 1000;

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
    const { seller, brand, description, stock } = row;
    return { ...toOffer(row), seller, brand, description, stock, images, categories };
  }

  /** Never from the cache: a cart shows the price of this moment. */
  async inCart(ids: readonly string[], locale: string) {
    if (ids.length === 0) return new Map<string, never>();
    const [rows, cards] = await Promise.all([
      selectOffers(this.db.tx, ids, this.languages(locale), ...OFFERED, 'seller'),
      this.cardsOf(ids),
    ]);
    return new Map(
      rows.map(({ isOnSale, priceMinor, currency, ...row }) => {
        const product = {
          ...row,
          slug: cards.get(row.id)?.slug ?? '',
          price: { amount: priceMinor, currency },
          image: cards.get(row.id)?.image ?? null,
        };
        return [row.id, { product, isAvailable: isOnSale && row.stock > 0 }];
      }),
    );
  }

  async toOrder(ids: readonly string[], locale: string) {
    if (ids.length === 0) return new Map<string, never>();
    const languages = this.languages(locale);
    const rows = await selectOffers(this.db.tx, ids, languages, ...OFFERED, 'sellerId', 'shopName');
    return new Map(rows.map((row) => [row.id, row]));
  }

  async onShelf<Named extends ShelfFields>(ids: readonly string[], ...names: Named) {
    return selectShelf(this.db.tx, ids, ...names);
  }

  async cardsOf(ids: readonly string[]) {
    const rows = await selectCards(this.db.tx, ids);
    return new Map(
      rows.map(({ id, slug, picture }) => [id, { slug, image: this.images.describe(picture) }]),
    );
  }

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
    const [rows, categories] = await Promise.all([
      selectSuggested(this.db.tx, best, languages),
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
    const items = rows.map(({ priceMinor, currency, picture, ...row }) => ({
      ...row,
      price: { amount: priceMinor, currency },
      image: this.images.describe(picture),
    }));
    return toPage(items, count, query);
  }

  async read(id: string, worker: CurrentUser): Promise<Product> {
    const row = await findManaged(this.db.tx, { id, worker }, ...STORED);
    if (!row) throw notFound();
    return this.describe(row);
  }

  async create(body: CreateProduct, worker: CurrentUser): Promise<Created> {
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
      const id = await this.insert(product, slug);
      await replaceTranslations(this.db.tx, id, translations);
      return { id };
    });
  }

  async update(
    id: string,
    change: UpdateProduct,
    version: number,
    worker: CurrentUser,
  ): Promise<Product> {
    const { translations, price, ...fields } = change;
    if (change.featured !== undefined && !isStaff(worker.roles)) {
      throw new ProblemException(403, PROBLEM_CODES.forbidden);
    }
    return this.cache.change(async () => {
      const row = await findManaged(this.db.tx, { id, worker }, 'sourceLocale');
      if (!row) throw notFound();
      const texts = translations ?? (await selectTranslations(this.db.tx, id, 'locale'));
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
      const row = await findManaged(this.db.tx, { id, worker, hold: true }, 'status');
      if (!row) throw notFound();
      const to = next(PRODUCT_TRANSITIONS, row.status, action);
      const moved = to && (await moveProduct(this.db.tx, id, row.status, to));
      if (!moved) throw refused(PROBLEM_CODES.invalidTransition);
      return this.describe(moved);
    });
  }

  private languages(requested: string): Languages {
    return { requested, fallback: this.config.store.defaultLocale };
  }

  private toSummaries(rows: readonly SummaryRow[]): ProductSummary[] {
    return rows.map((row) => ({ ...toOffer(row), image: this.images.describe(row.picture) }));
  }

  private async describe({ priceMinor, currency, ...row }: ProductRow): Promise<Product> {
    return {
      ...row,
      price: { amount: priceMinor, currency },
      translations: await selectTranslations(this.db.tx, row.id, 'locale', 'name', 'description'),
      images: await this.images.of(row.id),
    };
  }

  private requireMaySell(worker: CurrentUser): void {
    if (isStaff(worker.roles) || worker.emailVerified) return;
    throw new ProblemException(403, IDENTITY_PROBLEM_CODES.emailNotVerified);
  }

  private async shopFor({ sellerId }: CreateProduct, worker: CurrentUser): Promise<string> {
    if (isStaff(worker.roles) && sellerId !== undefined) return sellerId;
    const own = await findSellerIdOf(this.db.tx, worker.id);
    if (own === undefined) throw refused(CATALOG_PROBLEM_CODES.noShop);
    if (sellerId !== undefined && sellerId !== own) {
      throw refused(CATALOG_PROBLEM_CODES.unknownSeller);
    }
    return own;
  }

  private requireTexts(sourceLocale: string, translations: readonly { locale: string }[]): void {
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
    const candidates = slug === undefined ? slugsFor(product.name, 'product') : [slug];
    for (const candidate of candidates) {
      // eslint-disable-next-line no-await-in-loop -- the next one is only tried when this one is taken
      const id = await this.attempt(() =>
        insertProduct(this.db.tx, { ...product, slug: candidate }),
      );
      if (id !== undefined) return id;
    }
    throw refused(CATALOG_PROBLEM_CODES.slugTaken);
  }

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
  price: { amount: row.priceMinor, currency: row.currency },
  inStock: row.stock > 0,
  seller: { name: row.seller.name },
});

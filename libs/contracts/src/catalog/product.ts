import * as z from 'zod/mini';
import { listQuerySchema, searchQuerySchema } from '../common/list.js';
import { MAX_AMOUNT, moneySchema } from '../common/money.js';
import { pageQuerySchema } from '../common/pagination.js';
import { slugSchema } from '../common/slug.js';
import type { Transition } from '../common/transitions.js';
import { productImageSchema } from './image.js';

export const PRODUCT_STATUSES = ['draft', 'active', 'archived'] as const;

const productStatusSchema = z.enum(PRODUCT_STATUSES);

export type ProductStatus = z.infer<typeof productStatusSchema>;

export type ProductAction = 'publish' | 'unpublish' | 'archive' | 'restore';

export const PRODUCT_TRANSITIONS = [
  { from: 'draft', action: 'publish', to: 'active' },
  { from: 'active', action: 'unpublish', to: 'draft' },
  { from: 'draft', action: 'archive', to: 'archived' },
  { from: 'active', action: 'archive', to: 'archived' },
  { from: 'archived', action: 'restore', to: 'draft' },
] as const satisfies readonly Transition<ProductStatus, ProductAction>[];

export const shopSchema = z.object({ slug: slugSchema, name: z.string() });

export const productSummarySchema = z.object({
  id: z.uuid(),
  slug: slugSchema,
  name: z.string(),
  locale: z.string(),
  price: moneySchema,
  inStock: z.boolean(),
  image: z.nullable(productImageSchema),
  seller: z.pick(shopSchema, { name: true }),
});

export type ProductSummary = z.infer<typeof productSummarySchema>;

export const productDetailSchema = z.extend(z.omit(productSummarySchema, { image: true }), {
  seller: shopSchema,
  brand: z.nullable(z.string()),
  description: z.string(),
  stock: z.int(),
  images: z.array(productImageSchema),
  categories: z.array(z.object({ slug: slugSchema, name: z.string() })),
});

export type ProductDetail = z.infer<typeof productDetailSchema>;

export const relatedProductsSchema = z.object({ items: z.array(productSummarySchema) });

export type RelatedProducts = z.infer<typeof relatedProductsSchema>;

const amountInQuery = z.optional(
  z.coerce.number().check(z.int(), z.minimum(0), z.maximum(MAX_AMOUNT)),
);

export const listProductsQuerySchema = z.extend(
  z.extend(listQuerySchema(['relevance', 'created_at', 'price', 'name']), searchQuerySchema.shape),
  {
    category: z.optional(slugSchema),
    seller: z.optional(slugSchema),
    minPrice: amountInQuery,
    maxPrice: amountInQuery,
    featured: z.optional(z.stringbool()),
    inStock: z.optional(z.stringbool()),
  },
);

export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;

const productNameSchema = z.string().check(z.trim(), z.minLength(1), z.maxLength(200));
const descriptionSchema = z.string().check(z.trim(), z.maxLength(10_000));
const localeSchema = z.string().check(z.maxLength(35));

const translationsSchema = z
  .array(
    z.object({ locale: localeSchema, name: productNameSchema, description: descriptionSchema }),
  )
  .check(
    z.maxLength(50),
    z.refine((rows) => new Set(rows.map(({ locale }) => locale)).size === rows.length, {
      error: 'names a language twice',
    }),
  );

export const productSchema = z.object({
  id: z.uuid(),
  slug: slugSchema,
  status: productStatusSchema,
  categoryId: z.uuid(),
  name: z.string(),
  description: z.string(),
  sourceLocale: z.string(),
  translations: z.array(
    z.object({ locale: z.string(), name: z.string(), description: z.string() }),
  ),
  brand: z.nullable(z.string()),
  price: moneySchema,
  stock: z.int(),
  featured: z.boolean(),
  images: z.array(z.extend(productImageSchema, { id: z.uuid() })),
  version: z.int(),
});

export type Product = z.infer<typeof productSchema>;

export const managedProductSchema = z.extend(
  z.pick(productSchema, { id: true, status: true, name: true, price: true, stock: true }),
  { image: z.nullable(productImageSchema), seller: z.pick(shopSchema, { name: true }) },
);

export type ManagedProduct = z.infer<typeof managedProductSchema>;

export const listManagedProductsQuerySchema = z.extend(
  z.extend(pageQuerySchema, searchQuerySchema.shape),
  {
    status: z.optional(productStatusSchema),
    maxStock: z.optional(z.coerce.number().check(z.int(), z.minimum(0))),
  },
);

export type ListManagedProductsQuery = z.infer<typeof listManagedProductsQuerySchema>;

const amount = z.int().check(z.minimum(0), z.maximum(MAX_AMOUNT));
const stock = z.int().check(z.minimum(0), z.maximum(1_000_000));
const brand = z.string().check(z.trim(), z.minLength(1), z.maxLength(100));

export const createProductSchema = z.object({
  sellerId: z.optional(z.uuid()),
  categoryId: z.uuid(),
  slug: z.optional(slugSchema),
  name: productNameSchema,
  description: z._default(descriptionSchema, ''),
  sourceLocale: localeSchema,
  translations: z._default(translationsSchema, []),
  brand: z._default(z.nullable(brand), null),
  price: amount,
  stock: z._default(stock, 0),
});

export type CreateProduct = z.infer<typeof createProductSchema>;

export const updateProductSchema = z.object({
  categoryId: z.optional(z.uuid()),
  slug: z.optional(slugSchema),
  name: z.optional(productNameSchema),
  description: z.optional(descriptionSchema),
  sourceLocale: z.optional(localeSchema),
  translations: z.optional(translationsSchema),
  brand: z.optional(z.nullable(brand)),
  price: z.optional(amount),
  stock: z.optional(stock),
  featured: z.optional(z.boolean()),
});

export type UpdateProduct = z.infer<typeof updateProductSchema>;

export const orderImagesSchema = z.object({ imageIds: z.array(z.uuid()).check(z.maxLength(100)) });

export type OrderImages = z.infer<typeof orderImagesSchema>;

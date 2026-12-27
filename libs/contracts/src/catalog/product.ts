import * as z from 'zod';
import { listQuerySchema, searchQuerySchema } from '../common/list.js';
import { MAX_AMOUNT, moneySchema } from '../common/money.js';
import { slugSchema } from '../common/slug.js';
import type { Transition } from '../common/transitions.js';
import { productImageSchema } from './image.js';

/** `draft`: only its seller and staff see it. `active`: on sale. `archived`: withdrawn, and kept for the orders that name it. */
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

const shopSchema = z.object({ slug: slugSchema, name: z.string() });

export type Shop = z.infer<typeof shopSchema>;

export const productSummarySchema = z.object({
  id: z.uuid(),
  slug: slugSchema,
  name: z.string(),
  /** Code of the language `name` is in: not always the one that was asked for. */
  locale: z.string(),
  brand: z.string().nullable(),
  price: moneySchema,
  inStock: z.boolean(),
  image: productImageSchema.nullable(),
  seller: shopSchema,
});

export type ProductSummary = z.infer<typeof productSummarySchema>;

export const productDetailSchema = productSummarySchema.omit({ image: true }).extend({
  description: z.string(),
  stock: z.int(),
  images: z.array(productImageSchema),
  categories: z.array(z.object({ slug: slugSchema, name: z.string() })),
});

export type ProductDetail = z.infer<typeof productDetailSchema>;

export const relatedProductsSchema = z.object({ items: z.array(productSummarySchema) });

export type RelatedProducts = z.infer<typeof relatedProductsSchema>;

const amountInQuery = z.coerce.number().int().min(0).max(MAX_AMOUNT).optional();

/** The first sort is by how well a product fits the search text; without one, by age. */
export const listProductsQuerySchema = listQuerySchema(
  ['relevance', 'created_at', 'price', 'name'],
  'desc',
)
  .extend(searchQuerySchema.shape)
  .extend({
    category: slugSchema.optional(),
    seller: slugSchema.optional(),
    minPrice: amountInQuery,
    maxPrice: amountInQuery,
    featured: z.stringbool().optional(),
  });

export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;

const productNameSchema = z.string().trim().min(1).max(200);
const descriptionSchema = z.string().trim().max(10_000);
const localeSchema = z.string().max(35);

const translationsSchema = z
  .array(
    z.object({ locale: localeSchema, name: productNameSchema, description: descriptionSchema }),
  )
  .max(50)
  .refine((rows) => new Set(rows.map(({ locale }) => locale)).size === rows.length, {
    error: 'names a language twice',
  });

export const productSchema = z.object({
  id: z.uuid(),
  slug: slugSchema,
  status: productStatusSchema,
  sellerId: z.uuid(),
  categoryId: z.uuid(),
  name: z.string(),
  description: z.string(),
  sourceLocale: z.string(),
  translations: z.array(
    z.object({ locale: z.string(), name: z.string(), description: z.string() }),
  ),
  brand: z.string().nullable(),
  price: moneySchema,
  stock: z.int(),
  featured: z.boolean(),
  images: z.array(productImageSchema),
  version: z.int(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type Product = z.infer<typeof productSchema>;

export const managedProductSchema = productSchema
  .pick({
    id: true,
    slug: true,
    status: true,
    name: true,
    price: true,
    stock: true,
    featured: true,
    updatedAt: true,
  })
  .extend({ image: productImageSchema.nullable(), seller: shopSchema });

export type ManagedProduct = z.infer<typeof managedProductSchema>;

export const listManagedProductsQuerySchema = listQuerySchema(
  ['updated_at', 'name', 'price', 'stock'],
  'desc',
)
  .extend(searchQuerySchema.shape)
  .extend({ status: productStatusSchema.optional() });

export type ListManagedProductsQuery = z.infer<typeof listManagedProductsQuerySchema>;

const amount = z.int().min(0).max(MAX_AMOUNT);
const stock = z.int().min(0).max(1_000_000);
const brand = z.string().trim().min(1).max(100);

export const createProductSchema = z.object({
  /** Whose it is. Left out by a seller, whose own shop it is then. */
  sellerId: z.uuid().optional(),
  categoryId: z.uuid(),
  slug: slugSchema.optional(),
  name: productNameSchema,
  description: descriptionSchema.default(''),
  sourceLocale: localeSchema,
  translations: translationsSchema.default([]),
  brand: brand.nullable().default(null),
  /** In the smallest unit of the store's currency. */
  price: amount,
  stock: stock.default(0),
});

export type CreateProduct = z.infer<typeof createProductSchema>;

/** Only the fields sent change. `translations` replaces them all. */
export const updateProductSchema = z.object({
  categoryId: z.uuid().optional(),
  slug: slugSchema.optional(),
  name: productNameSchema.optional(),
  description: descriptionSchema.optional(),
  sourceLocale: localeSchema.optional(),
  translations: translationsSchema.optional(),
  brand: brand.nullable().optional(),
  price: amount.optional(),
  stock: stock.optional(),
  featured: z.boolean().optional(),
});

export type UpdateProduct = z.infer<typeof updateProductSchema>;

export const orderImagesSchema = z.object({ imageIds: z.array(z.uuid()).max(100) });

export type OrderImages = z.infer<typeof orderImagesSchema>;

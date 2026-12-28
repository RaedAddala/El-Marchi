import * as z from 'zod/mini';
import { slugSchema } from '../common/slug.js';
import { productImageSchema } from './image.js';

const categoryNameSchema = z.string().check(z.trim(), z.minLength(1), z.maxLength(80));

const categoryNodeSchema = z.object({
  id: z.uuid(),
  parentId: z.nullable(z.uuid()),
  slug: slugSchema,
  name: z.string(),
  image: z.nullable(productImageSchema),
});

export type CategoryNode = z.infer<typeof categoryNodeSchema>;

export const categoryTreeSchema = z.object({ items: z.array(categoryNodeSchema) });

export type CategoryTree = z.infer<typeof categoryTreeSchema>;

const categoryNamesSchema = z
  .array(z.object({ locale: z.string().check(z.maxLength(35)), name: categoryNameSchema }))
  .check(
    z.minLength(1),
    z.maxLength(50),
    z.refine((names) => new Set(names.map(({ locale }) => locale)).size === names.length, {
      error: 'names a language twice',
    }),
  );

export const categorySchema = z.object({
  id: z.uuid(),
  parentId: z.nullable(z.uuid()),
  slug: slugSchema,
  position: z.int().check(z.minimum(0)),
  names: z.array(z.object({ locale: z.string(), name: z.string() })),
  version: z.int(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type Category = z.infer<typeof categorySchema>;

export const createCategorySchema = z.object({
  parentId: z._default(z.nullable(z.uuid()), null),
  slug: slugSchema,
  position: z._default(z.int().check(z.minimum(0), z.maximum(10_000)), 0),
  names: categoryNamesSchema,
});

export type CreateCategory = z.infer<typeof createCategorySchema>;

/** Only the fields sent change. `names` replaces them all. */
export const updateCategorySchema = z.object({
  parentId: z.optional(z.nullable(z.uuid())),
  slug: z.optional(slugSchema),
  position: z.optional(z.int().check(z.minimum(0), z.maximum(10_000))),
  names: z.optional(categoryNamesSchema),
});

/** All that have this parent, in their new order. */
export const orderCategoriesSchema = z.object({
  parentId: z.nullable(z.uuid()),
  ids: z.array(z.uuid()).check(z.minLength(1), z.maxLength(1000)),
});

export type OrderCategories = z.infer<typeof orderCategoriesSchema>;

export type UpdateCategory = z.infer<typeof updateCategorySchema>;

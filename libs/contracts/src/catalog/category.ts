import * as z from 'zod';
import { slugSchema } from '../common/slug.js';
import { productImageSchema } from './image.js';

const categoryNameSchema = z.string().trim().min(1).max(80);

const categoryNodeSchema = z.object({
  id: z.uuid(),
  parentId: z.uuid().nullable(),
  slug: slugSchema,
  name: z.string(),
  image: productImageSchema.nullable(),
});

export type CategoryNode = z.infer<typeof categoryNodeSchema>;

export const categoryTreeSchema = z.object({ items: z.array(categoryNodeSchema) });

export type CategoryTree = z.infer<typeof categoryTreeSchema>;

const categoryNamesSchema = z
  .array(z.object({ locale: z.string().max(35), name: categoryNameSchema }))
  .min(1)
  .max(50)
  .refine((names) => new Set(names.map(({ locale }) => locale)).size === names.length, {
    error: 'names a language twice',
  });

export const categorySchema = z.object({
  id: z.uuid(),
  parentId: z.uuid().nullable(),
  slug: slugSchema,
  position: z.int().min(0),
  names: z.array(z.object({ locale: z.string(), name: z.string() })),
  version: z.int(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type Category = z.infer<typeof categorySchema>;

export const createCategorySchema = z.object({
  parentId: z.uuid().nullable().default(null),
  slug: slugSchema,
  position: z.int().min(0).max(10_000).default(0),
  names: categoryNamesSchema,
});

export type CreateCategory = z.infer<typeof createCategorySchema>;

/** Only the fields sent change. `names` replaces them all. */
export const updateCategorySchema = z.object({
  parentId: z.uuid().nullable().optional(),
  slug: slugSchema.optional(),
  position: z.int().min(0).max(10_000).optional(),
  names: categoryNamesSchema.optional(),
});

export type UpdateCategory = z.infer<typeof updateCategorySchema>;

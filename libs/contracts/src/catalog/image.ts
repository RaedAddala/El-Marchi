import * as z from 'zod/mini';

export const MAX_PRODUCT_IMAGES = 8;

export const productImageSchema = z.object({
  variants: z.array(
    z.object({
      width: z.int(),
      url: z.string(),
      avifUrl: z.nullable(z.string()),
    }),
  ),
});

export type ProductImage = z.infer<typeof productImageSchema>;

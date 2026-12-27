import * as z from 'zod/mini';

export const MAX_PRODUCT_IMAGES = 8;

export const productImageSchema = z.object({
  id: z.uuid(),
  width: z.int(),
  height: z.int(),
  variants: z.array(
    z.object({
      width: z.int(),
      height: z.int(),
      url: z.string(),
      /** The same picture in a third of the bytes; made a little after the upload. */
      avifUrl: z.nullable(z.string()),
    }),
  ),
});

export type ProductImage = z.infer<typeof productImageSchema>;

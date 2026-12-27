import * as z from 'zod';

export const MAX_PRODUCT_IMAGES = 8;

export const productImageSchema = z.object({
  id: z.uuid(),
  width: z.int(),
  height: z.int(),
  variants: z.array(z.object({ width: z.int(), height: z.int(), url: z.string() })),
});

export type ProductImage = z.infer<typeof productImageSchema>;

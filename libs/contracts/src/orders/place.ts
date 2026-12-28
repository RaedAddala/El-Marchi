import * as z from 'zod/mini';

/** ISO 3166-2, as in `TN-11`. */
export const regionCodeSchema = z.string().check(z.regex(/^[A-Z]{2}-[A-Z0-9]{1,4}$/));

export const cityNameSchema = z.string().check(z.trim(), z.minLength(1), z.maxLength(100));

export const placesSchema = z.object({
  /** In the order of the language. Empty for a country that has none. */
  regions: z.array(z.object({ code: regionCodeSchema, name: z.string() })),
  /** Those that shops send from: spelt the same way, a delivery within one costs less. */
  cities: z.array(z.object({ region: z.nullable(regionCodeSchema), name: z.string() })),
});

export type Places = z.infer<typeof placesSchema>;

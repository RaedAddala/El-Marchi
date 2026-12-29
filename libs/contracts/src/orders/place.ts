import * as z from 'zod/mini';

export const regionCodeSchema = z.string().check(z.regex(/^[A-Z]{2}-[A-Z0-9]{1,4}$/));

export const cityNameSchema = z.string().check(z.trim(), z.minLength(1), z.maxLength(100));

export const placesSchema = z.object({
  regions: z.array(z.object({ code: regionCodeSchema, name: z.string() })),
  cities: z.array(z.object({ region: z.nullable(regionCodeSchema), name: z.string() })),
});

export type Places = z.infer<typeof placesSchema>;

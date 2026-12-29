import * as z from 'zod/mini';
import { MAX_AMOUNT } from '../common/money.js';
import { cityNameSchema, regionCodeSchema } from './place.js';

export const shippingZoneSchema = z.enum(['city', 'region', 'country']);

export type ShippingZone = z.infer<typeof shippingZoneSchema>;

const fee = z.int().check(z.minimum(0), z.maximum(MAX_AMOUNT));

export const shippingTermsSchema = z.object({
  region: z.nullable(regionCodeSchema),
  city: cityNameSchema,
  cityFee: fee,
  regionFee: fee,
  countryFee: z.nullable(fee),
});

export type ShippingTerms = z.infer<typeof shippingTermsSchema>;

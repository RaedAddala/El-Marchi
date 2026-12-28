import * as z from 'zod/mini';
import { MAX_AMOUNT } from '../common/money.js';
import { cityNameSchema, regionCodeSchema } from './place.js';

/** How far a parcel goes, as seen from the shop. */
export const SHIPPING_ZONES = ['city', 'region', 'country'] as const;

export const shippingZoneSchema = z.enum(SHIPPING_ZONES);

export type ShippingZone = z.infer<typeof shippingZoneSchema>;

const fee = z.int().check(z.minimum(0), z.maximum(MAX_AMOUNT));

/** Only its shop changes them, so there is no version. Where it sends from, and what it asks for it, in the smallest unit of the currency. */
export const shippingTermsSchema = z.object({
  region: z.nullable(regionCodeSchema),
  city: z.string(),
  cityFee: fee,
  regionFee: fee,
  /** `null`: it does not deliver outside of its region. */
  countryFee: z.nullable(fee),
  updatedAt: z.iso.datetime(),
});

export type ShippingTerms = z.infer<typeof shippingTermsSchema>;

export const setShippingTermsSchema = z.object({
  region: z.nullable(regionCodeSchema),
  city: cityNameSchema,
  cityFee: fee,
  regionFee: fee,
  countryFee: z.nullable(fee),
});

export type SetShippingTerms = z.infer<typeof setShippingTermsSchema>;

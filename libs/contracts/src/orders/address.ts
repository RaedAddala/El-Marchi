import * as z from 'zod/mini';
import { personNameSchema, phoneSchema } from '../identity/fields.js';
import { cityNameSchema, regionCodeSchema } from './place.js';

export const MAX_ADDRESSES = 20;

const lineSchema = z.string().check(z.trim(), z.minLength(1), z.maxLength(200));

/** The country is the store's: it delivers nowhere else. */
const fields = {
  name: personNameSchema,
  phone: phoneSchema,
  line1: lineSchema,
  line2: z.nullable(lineSchema),
  city: cityNameSchema,
  region: z.nullable(regionCodeSchema),
  postalCode: z.nullable(z.string().check(z.trim(), z.minLength(1), z.maxLength(20))),
};

export const addressSchema = z.object({
  id: z.uuid(),
  ...fields,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type Address = z.infer<typeof addressSchema>;

export const createAddressSchema = z.object({
  ...fields,
  line2: z._default(fields.line2, null),
  region: z._default(fields.region, null),
  postalCode: z._default(fields.postalCode, null),
});

export type CreateAddress = z.infer<typeof createAddressSchema>;

export const updateAddressSchema = z.partial(z.object(fields));

export type UpdateAddress = z.infer<typeof updateAddressSchema>;

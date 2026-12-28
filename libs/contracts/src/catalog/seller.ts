import * as z from 'zod/mini';
import { listQuerySchema, searchQuerySchema } from '../common/list.js';
import { slugSchema } from '../common/slug.js';
import type { Transition } from '../common/transitions.js';

/** `suspended`: it and its products are out of sight, and it can be opened again. */
export const SELLER_STATUSES = ['active', 'suspended'] as const;

const sellerStatusSchema = z.enum(SELLER_STATUSES);

export type SellerStatus = z.infer<typeof sellerStatusSchema>;

export type SellerAction = 'suspend' | 'reopen';

export const SELLER_TRANSITIONS = [
  { from: 'active', action: 'suspend', to: 'suspended' },
  { from: 'suspended', action: 'reopen', to: 'active' },
] as const satisfies readonly Transition<SellerStatus, SellerAction>[];

export const sellerSchema = z.object({
  id: z.uuid(),
  ownerId: z.uuid(),
  name: z.string(),
  slug: slugSchema,
  status: sellerStatusSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type Seller = z.infer<typeof sellerSchema>;

export const managedSellerSchema = z.extend(sellerSchema, {
  owner: z.object({ name: z.string(), email: z.string() }),
});

export type ManagedSeller = z.infer<typeof managedSellerSchema>;

/** As shoppers see it. */
export const sellerSummarySchema = z.object({
  slug: slugSchema,
  name: z.string(),
  /** How many it has on sale. */
  products: z.int().check(z.minimum(1)),
});

export type SellerSummary = z.infer<typeof sellerSummarySchema>;

const nameSchema = z.string().check(z.trim(), z.minLength(1), z.maxLength(100));

/** The owner becomes a seller with it. */
export const createSellerSchema = z.object({
  ownerId: z.uuid(),
  name: nameSchema,
  slug: z.optional(slugSchema),
});

export type CreateSeller = z.infer<typeof createSellerSchema>;

/** Another `ownerId` hands the shop over. */
export const updateSellerSchema = z.object({
  ownerId: z.optional(z.uuid()),
  name: z.optional(nameSchema),
  slug: z.optional(slugSchema),
});

export type UpdateSeller = z.infer<typeof updateSellerSchema>;

export const listManagedSellersQuerySchema = z.extend(
  z.extend(listQuerySchema(['name', 'created_at']), searchQuerySchema.shape),
  { status: z.optional(sellerStatusSchema) },
);

export type ListManagedSellersQuery = z.infer<typeof listManagedSellersQuerySchema>;

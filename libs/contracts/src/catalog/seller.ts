import * as z from 'zod/mini';
import { searchQuerySchema } from '../common/list.js';
import { pageQuerySchema } from '../common/pagination.js';
import { slugSchema } from '../common/slug.js';
import type { Transition } from '../common/transitions.js';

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
});

export type Seller = z.infer<typeof sellerSchema>;

export const managedSellerSchema = z.extend(
  z.pick(sellerSchema, { id: true, name: true, status: true }),
  { owner: z.object({ name: z.string(), email: z.string() }) },
);

export type ManagedSeller = z.infer<typeof managedSellerSchema>;

export const sellerSummarySchema = z.object({
  slug: slugSchema,
  name: z.string(),
  products: z.int().check(z.minimum(1)),
});

export type SellerSummary = z.infer<typeof sellerSummarySchema>;

const nameSchema = z.string().check(z.trim(), z.minLength(1), z.maxLength(100));

export const createSellerSchema = z.object({
  ownerId: z.uuid(),
  name: nameSchema,
  slug: z.optional(slugSchema),
});

export type CreateSeller = z.infer<typeof createSellerSchema>;

export const updateSellerSchema = z.object({
  ownerId: z.optional(z.uuid()),
  name: z.optional(nameSchema),
  slug: z.optional(slugSchema),
});

export type UpdateSeller = z.infer<typeof updateSellerSchema>;

export const listManagedSellersQuerySchema = z.extend(
  z.extend(pageQuerySchema, searchQuerySchema.shape),
  { status: z.optional(sellerStatusSchema) },
);

export type ListManagedSellersQuery = z.infer<typeof listManagedSellersQuerySchema>;

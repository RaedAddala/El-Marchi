import * as z from 'zod/mini';
import { cartSchema } from '../cart/cart.js';
import { accountSchema } from '../identity/account.js';
import { activitySchema } from '../identity/auth-event.js';
import { sessionSchema } from '../identity/session.js';
import { addressSchema } from '../orders/address.js';
import { orderSchema } from '../orders/order.js';

/** Everything the store knows of a person, for them to keep or to take elsewhere. */
export const accountExportSchema = z.object({
  exportedAt: z.iso.datetime(),
  account: accountSchema,
  sessions: z.array(sessionSchema),
  activity: z.array(activitySchema),
  cart: cartSchema,
  addresses: z.array(addressSchema),
  orders: z.array(orderSchema),
});

export type AccountExport = z.infer<typeof accountExportSchema>;

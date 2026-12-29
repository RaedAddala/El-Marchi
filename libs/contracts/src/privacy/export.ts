import * as z from 'zod/mini';
import { cartSchema } from '../cart/cart.js';
import { accountSchema } from '../identity/account.js';
import { activitySchema } from '../identity/auth-event.js';
import { sessionSchema } from '../identity/session.js';
import { addressSchema } from '../orders/address.js';
import { orderSchema } from '../orders/order.js';

const since = { createdAt: z.iso.datetime() };

export const accountExportSchema = z.object({
  exportedAt: z.iso.datetime(),
  account: z.extend(accountSchema, since),
  sessions: z.array(z.extend(sessionSchema, since)),
  activity: z.array(activitySchema),
  cart: cartSchema,
  addresses: z.array(addressSchema),
  orders: z.array(orderSchema),
});

export type AccountExport = z.infer<typeof accountExportSchema>;

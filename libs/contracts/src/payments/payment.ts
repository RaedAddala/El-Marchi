import * as z from 'zod/mini';

/** The page of the provider where the customer pays. */
export const paymentPageSchema = z.object({ url: z.url() });

export type PaymentPage = z.infer<typeof paymentPageSchema>;

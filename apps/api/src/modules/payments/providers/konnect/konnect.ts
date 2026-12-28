import * as z from 'zod';
import { required, withDefault } from '../../../../platform/config/env.schema.js';
import { defineAdapter, PROVIDER_TIMEOUT_MS, type OnlineProvider } from '../../payment-provider.js';

const startedSchema = z.object({ payUrl: z.url(), paymentRef: z.string().min(1) });
const paymentSchema = z.object({
  payment: z.object({ status: z.string(), amount: z.number(), token: z.string() }),
});

const CURRENCIES = ['TND', 'EUR', 'USD'];
const MINUTE_MS = 60_000;

function createProvider(apiUrl: string, apiKey: string, walletId: string): OnlineProvider {
  async function call<Schema extends z.ZodType>(
    schema: Schema,
    path: string,
    body?: object,
  ): Promise<z.output<Schema>> {
    const response = await fetch(`${apiUrl}/payments/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'x-api-key': apiKey, ...(body && { 'Content-Type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Konnect answered ${response.status}`);
    return schema.parse(await response.json());
  }

  return {
    id: 'konnect',
    kind: 'online',
    supports: ({ currency }) => CURRENCIES.includes(currency),

    async start({ orderId, orderNumber, amountMinor, currency, expiresAt, webhookUrl }) {
      const { paymentRef, payUrl } = await call(startedSchema, 'init-payment', {
        receiverWalletId: walletId,
        token: currency,
        amount: amountMinor,
        type: 'immediate',
        description: orderNumber,
        orderId,
        lifespan: Math.ceil((expiresAt.getTime() - Date.now()) / MINUTE_MS),
        checkoutForm: true,
        addPaymentFeesToAmount: false,
        // The customer comes back through it too.
        webhook: webhookUrl,
      });
      return { ref: paymentRef, url: payUrl };
    },

    // It carries no signature, and need not: it only makes the store ask.
    readWebhook: ({ query }) => query.get('payment_ref') ?? undefined,

    async check(ref) {
      const { payment } = await call(paymentSchema, encodeURIComponent(ref));
      return {
        isPaid: payment.status === 'completed',
        amountMinor: payment.amount,
        currency: payment.token,
      };
    },
  };
}

export const konnect = defineAdapter({
  configSchema: z.object({
    KONNECT_API_KEY: required(z.string().trim().min(1)),
    KONNECT_WALLET_ID: required(z.string().trim().min(1)),
    KONNECT_API_URL: withDefault(
      z.url({ protocol: /^https?$/ }).transform((url) => url.replace(/\/$/, '')),
      'https://api.konnect.network/api/v2',
    ),
  }),
  create: (config) => [
    createProvider(config.KONNECT_API_URL, config.KONNECT_API_KEY, config.KONNECT_WALLET_ID),
  ],
});

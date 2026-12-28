import { PAYMENT_PROBLEM_CODES } from '@el-marchi/contracts';
import { Stripe } from 'stripe';
import * as z from 'zod';
import { required } from '../../../../platform/config/env.schema.js';
import { ProblemException } from '../../../../platform/http/problem.js';
import {
  defineAdapter,
  PROVIDER_TIMEOUT_MS,
  type OnlineProvider,
  type WebhookMessage,
} from '../../payment-provider.js';

/** https://docs.stripe.com/currencies#zero-decimal */
const WITHOUT_DECIMALS = new Set(
  'BIF CLP DJF GNF JPY KMF KRW MGA PYG RWF VND VUV XAF XOF XPF'.split(' '),
);

/** Only where one of ours is one of theirs: ISK, for one, has no decimals here and two there. */
function hasSameUnits(currency: string): boolean {
  const format = new Intl.NumberFormat('en', { style: 'currency', currency });
  const digits = format.resolvedOptions().maximumFractionDigits;
  return digits === (WITHOUT_DECIMALS.has(currency) ? 0 : 2);
}

function createProvider(secretKey: string, webhookSecret: string): OnlineProvider {
  const client = new Stripe(secretKey, {
    httpClient: Stripe.createFetchHttpClient(),
    timeout: PROVIDER_TIMEOUT_MS,
    maxNetworkRetries: 1,
    telemetry: false,
  });

  const eventIn = ({ headers, body }: WebhookMessage): Stripe.Event => {
    try {
      const signature = headers['stripe-signature'] ?? '';
      return client.webhooks.constructEvent(body, signature, webhookSecret);
    } catch (cause) {
      throw new ProblemException(400, PAYMENT_PROBLEM_CODES.invalidWebhook, { cause });
    }
  };

  return {
    id: 'stripe',
    kind: 'online',
    supports: ({ currency }) => hasSameUnits(currency),

    async start({ orderId, orderNumber, amountMinor, currency, expiresAt, returnUrl, cancelUrl }) {
      const { id, url } = await client.checkout.sessions.create({
        mode: 'payment',
        // Others can take days, and the goods would wait for them.
        allowed_payment_method_types: ['card'],
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: currency.toLowerCase(),
              unit_amount: amountMinor,
              product_data: { name: orderNumber },
            },
          },
        ],
        client_reference_id: orderId,
        expires_at: Math.floor(expiresAt.getTime() / 1000),
        success_url: returnUrl,
        cancel_url: cancelUrl,
      });
      if (!url) throw new Error(`Stripe gave no page for the session ${id}`);
      return { ref: id, url };
    },

    readWebhook(message) {
      const event = eventIn(message);
      return event.type === 'checkout.session.completed' ? event.data.object.id : undefined;
    },

    async check(ref) {
      const session = await client.checkout.sessions.retrieve(ref);
      return {
        isPaid: session.payment_status === 'paid',
        amountMinor: session.amount_total ?? 0,
        currency: (session.currency ?? '').toUpperCase(),
      };
    },

    async refund(ref, amountMinor, key) {
      const { payment_intent: intent } = await client.checkout.sessions.retrieve(ref);
      if (!intent) throw new Error(`The session ${ref} has no payment to give back`);
      const { status } = await client.refunds.create(
        { payment_intent: typeof intent === 'string' ? intent : intent.id, amount: amountMinor },
        { idempotencyKey: key },
      );
      if (status === 'failed' || status === 'canceled') throw new Error(`The refund is ${status}`);
    },
  };
}

export const stripe = defineAdapter({
  configSchema: z.object({
    STRIPE_SECRET_KEY: required(z.string().trim().min(1)),
    STRIPE_WEBHOOK_SECRET: required(z.string().trim().min(1)),
  }),
  create: (config) => [createProvider(config.STRIPE_SECRET_KEY, config.STRIPE_WEBHOOK_SECRET)],
});

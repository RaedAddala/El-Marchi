import { randomUUID } from 'node:crypto';
import { Stripe } from 'stripe';
import { GenericContainer, Wait } from 'testcontainers';
import { vi } from 'vitest';

const realFetch = globalThis.fetch;

export interface Message {
  readonly method: 'get' | 'post';
  readonly query?: Readonly<Record<string, string>>;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string;
}

interface Payment {
  readonly amount: number;
  readonly currency: string;
  readonly fields: Readonly<Record<string, unknown>>;
  paid: number;
}

/** The server of a provider: it remembers what it was asked, and people pay there. */
export abstract class Gateway {
  abstract readonly id: string;
  abstract readonly origin: string;
  abstract readonly env: Readonly<Record<string, string>>;
  /** Whether the store can give money back without a person. */
  abstract readonly canRefund: boolean;
  /** What it sends when somebody has paid. */
  abstract message(ref: string): Message;
  /** The same from a stranger, who knows everything but the secrets. */
  abstract forged(ref: string): Message;
  protected abstract answer(request: Request, path: string): Promise<object | undefined>;

  readonly payments = new Map<string, Payment>();
  /** By the key they were asked with. */
  readonly refunds = new Map<string, { readonly ref: string; readonly amount: number }>();
  isDown = false;

  /** The page of a payment ends with its reference. */
  pay(url: string, amount?: number): string {
    const ref = url.split('/').at(-1) ?? '';
    const payment = this.payments.get(ref);
    if (!payment) throw new Error(`${this.id} knows no payment ${ref}`);
    payment.paid = amount ?? payment.amount;
    return ref;
  }

  refundedOf(ref: string): number {
    const own = [...this.refunds.values()].filter((refund) => refund.ref === ref);
    return own.reduce((sum, { amount }) => sum + amount, 0);
  }

  async handle(request: Request): Promise<Response> {
    if (this.isDown) return new Response(null, { status: 502 });
    const answer = await this.answer(request, new URL(request.url).pathname);
    return answer ? Response.json(answer) : new Response('{}', { status: 404 });
  }

  protected open(fields: Readonly<Record<string, unknown>>, amount: number, currency: string) {
    const ref = randomUUID().replaceAll('-', '');
    this.payments.set(ref, { amount, currency, fields, paid: 0 });
    return { ref, url: `${this.origin}/pay/${ref}` };
  }
}

/** Before the API starts: it takes their variables, and reaches them where it would the real ones. */
export function useGateways(gateways: readonly Gateway[]): void {
  for (const { env } of gateways) {
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  }
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const asked = new Request(input, init);
    const gateway = gateways.find(({ origin }) => origin === new URL(asked.url).origin);
    return gateway ? gateway.handle(asked) : realFetch(input, init);
  });
}

/** Each request also goes to Stripe's own mock, which knows what the real one accepts. */
export class StripeGateway extends Gateway {
  static async start(): Promise<StripeGateway> {
    const container = await new GenericContainer('stripe/stripe-mock:v0.208.0')
      .withExposedPorts(12_111)
      .withWaitStrategy(Wait.forListeningPorts())
      .start();
    return new StripeGateway(`http://${container.getHost()}:${container.getMappedPort(12_111)}`);
  }

  readonly id = 'stripe';
  readonly origin = 'https://api.stripe.com';
  readonly canRefund = true;
  readonly env = { STRIPE_SECRET_KEY: 'sk_test_123', STRIPE_WEBHOOK_SECRET: 'whsec_test' };

  private constructor(private readonly mock: string) {
    super();
  }

  message(ref: string): Message {
    return this.signed(ref, this.env.STRIPE_WEBHOOK_SECRET);
  }

  forged(ref: string): Message {
    return this.signed(ref, 'whsec_guessed');
  }

  protected async answer(request: Request, path: string) {
    const body = await request.text();
    const checked = await fetch(this.mock + path, {
      method: request.method,
      headers: request.headers,
      ...(body && { body }),
    });
    if (!checked.ok) throw new Error(`Stripe would refuse this: ${await checked.text()}`);
    const fields = Object.fromEntries(new URLSearchParams(body));
    if (request.method === 'GET') return this.session(path.split('/').at(-1) ?? '');
    if (path === '/v1/refunds') {
      const refund = { ref: fields['payment_intent'] ?? '', amount: Number(fields['amount']) };
      this.refunds.set(request.headers.get('idempotency-key') ?? '', refund);
      return { object: 'refund', status: 'succeeded' };
    }
    const price = 'line_items[0][price_data]';
    const { ref, url } = this.open(
      fields,
      Number(fields[`${price}[unit_amount]`]),
      fields[`${price}[currency]`] ?? '',
    );
    return { ...this.session(ref), url };
  }

  private session(id: string) {
    const payment = this.payments.get(id);
    if (!payment) return undefined;
    const isPaid = payment.paid > 0;
    return {
      id,
      object: 'checkout.session',
      amount_total: isPaid ? payment.paid : payment.amount,
      currency: payment.currency,
      payment_status: isPaid ? 'paid' : 'unpaid',
      payment_intent: isPaid ? id : null,
    };
  }

  private signed(ref: string, secret: string): Message {
    const payload = JSON.stringify({
      id: `evt_${randomUUID()}`,
      object: 'event',
      type: 'checkout.session.completed',
      data: { object: { id: ref, object: 'checkout.session', payment_status: 'paid' } },
    });
    const signature = new Stripe('sk').webhooks.generateTestHeaderString({ payload, secret });
    return {
      method: 'post',
      headers: { 'Content-Type': 'application/json', 'Stripe-Signature': signature },
      body: payload,
    };
  }
}

/** As its documentation says it answers: https://docs.konnect.network */
export class KonnectGateway extends Gateway {
  readonly id = 'konnect';
  readonly origin = 'https://api.konnect.test';
  readonly canRefund = false;
  readonly env = {
    KONNECT_API_KEY: 'organisation:key',
    KONNECT_WALLET_ID: 'wallet',
    KONNECT_API_URL: `${this.origin}/api/v2`,
  };

  message(ref: string): Message {
    return { method: 'get', query: { payment_ref: ref } };
  }

  /** It signs nothing, so a stranger can send the very same. */
  forged(ref: string): Message {
    return this.message(ref);
  }

  protected async answer(request: Request, path: string) {
    if (request.headers.get('x-api-key') !== this.env.KONNECT_API_KEY) return undefined;
    if (path === '/api/v2/payments/init-payment') {
      const fields = (await request.json()) as { amount: number; token: string };
      const { ref, url } = this.open({ ...fields }, fields.amount, fields.token);
      return { payUrl: url, paymentRef: ref };
    }
    const id = path.split('/').at(-1) ?? '';
    const payment = this.payments.get(id);
    if (!payment) return undefined;
    const { amount, currency: token, paid } = payment;
    const status = paid > 0 ? 'completed' : 'pending';
    return { payment: { id, status, amount: paid || amount, token, transactions: [] } };
  }
}

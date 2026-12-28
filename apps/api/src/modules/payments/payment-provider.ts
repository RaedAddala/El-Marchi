import type { IncomingHttpHeaders } from 'node:http';
import type * as z from 'zod';
import type { PaymentTerms } from '../orders/index.js';

export interface Payable {
  readonly amountMinor: number;
  readonly currency: string;
  readonly country: string;
}

interface Method {
  /** Stored with the order, and the name of its text: `payment.<id>`. */
  readonly id: string;
  supports(order: Payable): boolean;
}

/** People handle the money. */
export interface OfflineProvider extends Method {
  readonly kind: 'offline';
  terms(now: Date): PaymentTerms;
}

export interface PaymentRequest {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly expiresAt: Date;
  /** Where the provider sends the customer: after paying, and after turning back. */
  readonly returnUrl: string;
  readonly cancelUrl: string;
  readonly webhookUrl: string;
}

export interface WebhookMessage {
  readonly headers: IncomingHttpHeaders;
  readonly query: URLSearchParams;
  readonly body: Buffer;
}

export interface PaymentState {
  readonly isPaid: boolean;
  readonly amountMinor: number;
  readonly currency: string;
}

/** The customer pays on the provider's own page. */
export interface OnlineProvider extends Method {
  readonly kind: 'online';
  start(request: PaymentRequest): Promise<{ readonly ref: string; readonly url: string }>;
  /**
   * Which payment a message is about; `undefined` when it is about none. Only that: whether it is
   * paid, the store asks with `check`. Throws a 400 for a message with a wrong signature.
   */
  readWebhook(message: WebhookMessage): string | undefined;
  check(ref: string): Promise<PaymentState>;
  /** Left out by a provider that cannot. The same `key` never pays back twice. */
  refund?(ref: string, amountMinor: number, key: string): Promise<void>;
}

export type PaymentProvider = OfflineProvider | OnlineProvider;

/** What a folder in `providers/` exports. Its variables are read only when the store names it. */
export interface PaymentAdapter<Schema extends z.ZodType = z.ZodType> {
  readonly configSchema: Schema;
  create(config: z.output<Schema>): readonly PaymentProvider[];
}

/** Keeps the type of the variables from the schema to `create`. */
export const defineAdapter = <Schema extends z.ZodType>(
  adapter: PaymentAdapter<Schema>,
): PaymentAdapter<Schema> => adapter;

/** Longer than any of them takes, and shorter than a customer waits. */
export const PROVIDER_TIMEOUT_MS = 10_000;

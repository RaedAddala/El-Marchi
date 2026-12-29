import { PAYMENT_PROBLEM_CODES } from '@el-marchi/contracts';
import type { IncomingHttpHeaders } from 'node:http';
import type * as z from 'zod';
import { ProblemException } from '../../platform/http/problem.js';
import type { PaymentTerms } from '../orders/index.js';

interface Method {
  readonly id: string;
  supports(currency: string): boolean;
}

export interface OfflineProvider extends Method {
  readonly kind: 'offline';
  terms(now: Date): PaymentTerms;
}

interface PaymentRequest {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly expiresAt: Date;
  readonly returnUrl: string;
  readonly cancelUrl: string;
  readonly webhookUrl: string;
}

export interface WebhookMessage {
  readonly headers: IncomingHttpHeaders;
  readonly query: URLSearchParams;
  readonly body: Buffer;
}

interface PaymentState {
  readonly isPaid: boolean;
  readonly amountMinor: number;
  readonly currency: string;
}

export interface OnlineProvider extends Method {
  readonly kind: 'online';
  start(request: PaymentRequest): Promise<{ readonly ref: string; readonly url: string }>;
  /** Only says which payment; `check` says whether it is paid. */
  readWebhook(message: WebhookMessage): string | undefined;
  check(ref: string): Promise<PaymentState>;
  /** Optional. The same `key` never pays back twice. */
  refund?(ref: string, amountMinor: number, key: string): Promise<void>;
}

export type PaymentProvider = OfflineProvider | OnlineProvider;

export interface PaymentAdapter<Schema extends z.ZodType = z.ZodType> {
  readonly configSchema: Schema;
  create(config: z.output<Schema>): readonly PaymentProvider[];
}

export const defineAdapter = <Schema extends z.ZodType>(
  adapter: PaymentAdapter<Schema>,
): PaymentAdapter<Schema> => adapter;

export const PROVIDER_TIMEOUT_MS = 10_000;

export const unavailable = (cause: unknown): never => {
  throw new ProblemException(503, PAYMENT_PROBLEM_CODES.providerUnavailable, { cause });
};

import { Inject } from '@nestjs/common';
import * as z from 'zod';
import { envSchema } from './env.schema.js';

/** The API's configuration, read once from the environment when it starts. */
export interface Config {
  readonly env: 'development' | 'test' | 'production';
  readonly port: number;
  /** How many proxies in front of the API to believe when they name the client address. */
  readonly trustProxy: number;
  readonly logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  readonly databaseUrl: string;
  readonly store: {
    readonly name: string;
    /** ISO 4217. */
    readonly currency: string;
    /** ISO 3166-1 alpha-2. */
    readonly country: string;
    readonly locales: readonly string[];
    readonly defaultLocale: string;
  };
  /** Absent when no SMTP server is configured: mail is off. */
  readonly mail: { readonly smtpUrl: string; readonly from: string } | undefined;
  readonly paymentProviders: readonly string[];
}

/** Injection token of the {@link Config}. */
export const CONFIG = Symbol('CONFIG');

/** Injects the {@link Config}. */
export const InjectConfig = (): ParameterDecorator => Inject(CONFIG);

/** Thrown when the environment is incomplete or wrong. The message names each variable, never a value. */
export class InvalidEnvironmentError extends Error {
  override readonly name = 'InvalidEnvironmentError';

  constructor(readonly problems: readonly string[]) {
    super(
      [
        'The environment is not valid:',
        ...problems.map((problem) => `  - ${problem}`),
        'Every variable is described in .env.example.',
      ].join('\n'),
    );
  }
}

/** Validates the environment and turns it into the {@link Config}. */
export function loadConfig(environment: Readonly<Record<string, string | undefined>>): Config {
  const parsed = envSchema.safeParse(environment);
  if (!parsed.success) throw new InvalidEnvironmentError(describe(parsed.error, environment));

  const env = parsed.data;
  return {
    env: env.NODE_ENV,
    port: env.API_PORT,
    trustProxy: env.TRUST_PROXY,
    logLevel: env.LOG_LEVEL,
    databaseUrl: env.DATABASE_URL,
    store: {
      name: env.STORE_NAME,
      currency: env.STORE_CURRENCY,
      country: env.STORE_COUNTRY,
      locales: env.STORE_LOCALES,
      defaultLocale: env.STORE_DEFAULT_LOCALE,
    },
    mail:
      env.SMTP_URL !== undefined && env.MAIL_FROM !== undefined
        ? { smtpUrl: env.SMTP_URL, from: env.MAIL_FROM }
        : undefined,
    paymentProviders: env.PAYMENT_PROVIDERS,
  };
}

function describe(
  error: z.ZodError,
  environment: Readonly<Record<string, string | undefined>>,
): string[] {
  return error.issues.map((issue) => {
    const name = String(issue.path[0] ?? 'environment');
    const value = environment[name];
    const missing = value === undefined || value.trim() === '';
    // A rule that spans two variables explains itself; anything else about a
    // missing variable comes down to "set it".
    return `${name}: ${missing && issue.code !== 'custom' ? 'is required' : issue.message}`;
  });
}

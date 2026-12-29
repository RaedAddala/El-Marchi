import { storeConfigSchema } from '@el-marchi/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { BASE_ENV, useEnv, withApp } from './support/app.js';

it('reports the store as the environment describes it, and nothing of how it is wired', async () => {
  const env = {
    STORE_NAME: 'متجر',
    STORE_CURRENCY: 'TND',
    STORE_COUNTRY: 'TN',
    STORE_TIME_ZONE: 'Africa/Tunis',
    STORE_LOCALES: 'en, ar',
    STORE_DEFAULT_LOCALE: 'ar',
    SMTP_URL: 'smtp://mailer:secret@localhost:1025',
    MAIL_FROM: 'Store <shop@example.test>',
  };
  await withApp({ env }, async (api) => {
    const response = await api.http.get('/api/v1/config').expect(200);

    expect(storeConfigSchema.parse(response.body)).toEqual({
      name: 'متجر',
      currency: 'TND',
      country: 'TN',
      timeZone: 'Africa/Tunis',
      locales: ['en', 'ar'],
      defaultLocale: 'ar',
      mailEnabled: true,
      twoFactor: 'off',
      paymentProviders: ['manual'],
    });
    expect(JSON.stringify(response.body)).not.toMatch(/smtp|secret|postgres|example\.test/);
  });
});

describe('starting the application', () => {
  afterEach(() => {
    useEnv({});
  });

  it('refuses to start without a required variable, and names it', async () => {
    useEnv({ ...BASE_ENV });

    await expect(createApp()).rejects.toThrow(/DATABASE_URL: is required/);
  });

  it('names every variable that is wrong, and none of their values', async () => {
    useEnv({
      ...BASE_ENV,
      DATABASE_URL: 'mysql://root:hunter2@localhost/shop',
      STORE_CURRENCY: 'euros',
      STORE_COUNTRY: 'UK',
      STORE_TIME_ZONE: 'Mars/Olympus',
      STORE_DEFAULT_LOCALE: 'de',
    });

    const failure = await createApp().then(
      () => undefined,
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(Error);
    const { message } = failure as Error;
    expect(message).toContain('DATABASE_URL: must be a postgres:// connection URL');
    expect(message).toContain('STORE_CURRENCY: must be an ISO 4217 currency code');
    expect(message).toContain('STORE_COUNTRY: must be an ISO 3166-1 two-letter country code');
    expect(message).toContain('STORE_TIME_ZONE: must be an IANA time zone');
    expect(message).toContain('STORE_DEFAULT_LOCALE: must be one of STORE_LOCALES');
    expect(message).not.toMatch(/hunter2|mysql|euros|Mars/);
  });
});

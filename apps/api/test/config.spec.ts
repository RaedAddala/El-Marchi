import { storeConfigSchema } from '@el-marchi/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { BASE_ENV, startTestApp, useEnv, type TestApp } from './support/app.js';

describe('GET /api/v1/config', () => {
  let api: TestApp | undefined;

  afterEach(async () => {
    await api?.close();
    api = undefined;
  });

  it('reports the store as the environment describes it', async () => {
    api = await startTestApp();

    const response = await api.http.get('/api/v1/config').expect(200);

    expect(storeConfigSchema.parse(response.body)).toEqual({
      name: 'Test Store',
      currency: 'EUR',
      country: 'FR',
      timeZone: 'Europe/Paris',
      locales: ['ar', 'fr', 'en'],
      defaultLocale: 'fr',
      mailEnabled: false,
      twoFactor: 'off',
      paymentProviders: ['manual'],
    });
  });

  it('follows a different environment', async () => {
    api = await startTestApp({
      env: {
        STORE_NAME: 'متجر',
        STORE_CURRENCY: 'TND',
        STORE_COUNTRY: 'TN',
        STORE_TIME_ZONE: 'Africa/Tunis',
        STORE_LOCALES: 'en, ar',
        STORE_DEFAULT_LOCALE: 'ar',
        SMTP_URL: 'smtp://localhost:1025',
        MAIL_FROM: 'Store <shop@example.test>',
        PAYMENT_PROVIDERS: 'manual,stripe',
      },
    });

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
      paymentProviders: ['manual', 'stripe'],
    });
  });

  it('says nothing about how the deployment is wired', async () => {
    api = await startTestApp({
      env: { SMTP_URL: 'smtp://mailer:secret@localhost:1025', MAIL_FROM: 'shop@example.test' },
    });

    const response = await api.http.get('/api/v1/config').expect(200);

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
    expect(message).toContain('STORE_TIME_ZONE: must be an IANA time zone');
    expect(message).toContain('STORE_DEFAULT_LOCALE: must be one of STORE_LOCALES');
    expect(message).not.toMatch(/hunter2|mysql|euros|Mars/);
  });
});

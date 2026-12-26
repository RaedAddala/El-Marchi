import { LOCALE_COOKIE, LOCALE_HEADER } from '@el-marchi/i18n';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp, type TestApp } from './support/app.js';
import { SamplesController } from './support/samples.js';

describe('the language a request is answered in', () => {
  let api: TestApp;

  const localeFor = async (headers: Record<string, string>) => {
    const response = await api.http.get('/api/v1/samples/locale').set(headers).expect(200);
    return (response.body as { locale: string }).locale;
  };

  beforeAll(async () => {
    // French is the default; German is not on offer.
    api = await startTestApp({ controllers: [SamplesController] });
  });

  afterAll(async () => {
    await api.close();
  });

  it('is the store default when the request says nothing', async () => {
    expect(await localeFor({})).toBe('fr');
  });

  it('follows Accept-Language', async () => {
    expect(await localeFor({ 'Accept-Language': 'de-DE, ar-TN;q=0.8, en;q=0.5' })).toBe('ar');
  });

  it('prefers the saved choice to Accept-Language', async () => {
    expect(
      await localeFor({ Cookie: `theme=dark; ${LOCALE_COOKIE}=en`, 'Accept-Language': 'ar' }),
    ).toBe('en');
  });

  it('prefers the language of the page to everything else', async () => {
    expect(
      await localeFor({
        [LOCALE_HEADER]: 'ar',
        Cookie: `${LOCALE_COOKIE}=en`,
        'Accept-Language': 'fr',
      }),
    ).toBe('ar');
  });

  it('skips a language that is not on offer instead of failing', async () => {
    expect(await localeFor({ [LOCALE_HEADER]: 'de', Cookie: `${LOCALE_COOKIE}=xx` })).toBe('fr');
  });
});

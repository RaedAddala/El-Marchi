import { LOCALE_COOKIE, LOCALE_HEADER } from '@el-marchi/i18n';
import { expect, it } from 'vitest';
import { withApp } from './support/app.js';
import { SamplesController } from './support/samples.js';

it('answers in the language of the page, else the saved one, else the browser’s, else the store’s', async () => {
  await withApp({ controllers: [SamplesController] }, async (api) => {
    const cases: [Record<string, string>, string][] = [
      [{}, 'fr'],
      [{ 'Accept-Language': 'de-DE, ar-TN;q=0.8, en;q=0.5' }, 'ar'],
      [{ Cookie: `theme=dark; ${LOCALE_COOKIE}=en`, 'Accept-Language': 'ar' }, 'en'],
      [{ [LOCALE_HEADER]: 'ar', Cookie: `${LOCALE_COOKIE}=en`, 'Accept-Language': 'fr' }, 'ar'],
      [{ [LOCALE_HEADER]: 'de', Cookie: `${LOCALE_COOKIE}=xx` }, 'fr'],
    ];
    for (const [headers, expected] of cases) {
      const response = await api.http.get('/api/v1/samples/locale').set(headers).expect(200);
      expect(response.body, JSON.stringify(headers)).toEqual({ locale: expected });
    }
  });
});

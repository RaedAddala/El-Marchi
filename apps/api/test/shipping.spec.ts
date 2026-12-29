import { placesSchema, type ShippingTerms } from '@el-marchi/contracts';
import type TestAgent from 'supertest/lib/agent.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp, type TestApp } from './support/app.js';
import { addCategory, addProduct, addShop, type Shop } from './support/catalog.js';
import { addAddress, fill, quote } from './support/orders.js';
import { addPerson, signedIn } from './support/people.js';
import { refusal } from './support/problems.js';

const TERMS: ShippingTerms = {
  region: 'TN-11',
  city: 'La Goulette',
  cityFee: 4000,
  regionFee: 7000,
  countryFee: 9000,
};

describe('what sending costs', () => {
  let api: TestApp;
  let shop: Shop;
  let staff: TestAgent;
  let browser: TestAgent;

  beforeAll(async () => {
    api = await startTestApp({ env: { STORE_COUNTRY: 'TN', STORE_LOCALES: 'ar,fr,en' } });
    shop = await addShop(api);
    staff = await signedIn(api, await addPerson(api, 'manager'));
    browser = await signedIn(api, await addPerson(api));
  });

  afterAll(async () => {
    await api.close();
  });

  const at = ({ id }: Shop) => `/api/v1/sellers/${id}/shipping`;
  const rateTo = async (region: string, city: string) => {
    const { parcels } = await quote(browser, await addAddress(browser, { region, city }));
    return parcels.map(({ zone, shipping }) => [zone, shipping?.amount])[0];
  };

  it('knows the regions of the country, in the language of the page', async () => {
    const regionsIn = async (locale: string) => {
      const response = await api.http.get('/api/v1/places').set('X-Locale', locale).expect(200);
      return placesSchema.parse(response.body).regions;
    };
    const arabic = await regionsIn('ar');
    expect(arabic).toHaveLength(24);
    expect(arabic).toContainEqual({ code: 'TN-61', name: 'صفاقس' });
    expect(await regionsIn('fr')).toContainEqual({ code: 'TN-14', name: 'La Manouba' });
    expect(await regionsIn('en')).toContainEqual({ code: 'TN-14', name: 'Manouba' });
  });

  it('is said by the shop itself, and by nobody else’s', async () => {
    await shop.browser.get(at(shop)).expect(404);
    const mine = await shop.browser.get('/api/v1/me/shop').expect(200);
    expect(mine.body).toMatchObject({ id: shop.id });
    const set = await shop.browser.patch(at(shop)).send(TERMS).expect(200);
    expect(set.body).toMatchObject(TERMS);

    const other = await addShop(api);
    await other.browser.patch(at(shop)).send(TERMS).expect(404);
    const customer = await signedIn(api, await addPerson(api));
    await customer.patch(at(shop)).send(TERMS).expect(403);
    await staff.get(at(shop)).expect(200);

    const places = await api.http.get('/api/v1/places').expect(200);
    expect(placesSchema.parse(places.body).cities).toEqual([
      { region: 'TN-11', name: 'La Goulette' },
    ]);
  });

  it('depends on how far it is', async () => {
    await shop.browser.patch(at(shop)).send(TERMS).expect(200);
    await fill(browser, [await addProduct(shop, await addCategory(staff)), 1]);
    expect(await rateTo('TN-11', 'LA GOULÉTTE')).toEqual(['city', 4000]);
    expect(await rateTo('TN-11', 'Carthage')).toEqual(['region', 7000]);
    expect(await rateTo('TN-61', 'La Goulette')).toEqual(['country', 9000]);

    await shop.browser
      .patch(at(shop))
      .send({ ...TERMS, countryFee: null })
      .expect(200);
    expect(await rateTo('TN-61', 'Sfax')).toEqual([null, undefined]);
  });

  it('is refused for a region the country does not have', async () => {
    for (const region of ['FR-IDF', null]) {
      const response = await shop.browser.patch(at(shop)).send({ ...TERMS, region });
      expect(refusal(response)).toEqual([400, 'unknown_region']);
    }
  });
});

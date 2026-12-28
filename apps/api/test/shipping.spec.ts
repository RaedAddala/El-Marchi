import { placesSchema, problemSchema, type SetShippingTerms } from '@el-marchi/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ShippingService } from '../src/modules/shipping/index.js';
import { startTestApp, type TestApp } from './support/app.js';
import { addShop, type Shop } from './support/catalog.js';
import { addPerson, signedIn } from './support/people.js';

const TERMS: SetShippingTerms = {
  region: 'TN-11',
  city: 'La Goulette',
  cityFee: 4000,
  regionFee: 7000,
  countryFee: 9000,
};

describe('what sending costs', () => {
  let api: TestApp;
  let shop: Shop;

  beforeAll(async () => {
    api = await startTestApp({ env: { STORE_COUNTRY: 'TN', STORE_LOCALES: 'ar,fr,en' } });
    shop = await addShop(api);
  });

  afterAll(async () => {
    await api.close();
  });

  const at = ({ id }: Shop) => `/api/v1/sellers/${id}/shipping`;
  const rateTo = async (region: string, city: string) =>
    (await api.app.get(ShippingService).rates([shop.id], { region, city })).get(shop.id);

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
    const manager = await signedIn(api, await addPerson(api, 'manager'));
    await manager.get(at(shop)).expect(200);

    const places = await api.http.get('/api/v1/places').expect(200);
    expect(placesSchema.parse(places.body).cities).toEqual([
      { region: 'TN-11', name: 'La Goulette' },
    ]);
  });

  it('depends on how far it is', async () => {
    await shop.browser.patch(at(shop)).send(TERMS).expect(200);
    expect(await rateTo('TN-11', 'LA GOULÉTTE')).toEqual({ zone: 'city', feeMinor: 4000 });
    expect(await rateTo('TN-11', 'Carthage')).toEqual({ zone: 'region', feeMinor: 7000 });
    // Two regions can each have a town of that name.
    expect(await rateTo('TN-61', 'La Goulette')).toEqual({ zone: 'country', feeMinor: 9000 });

    await shop.browser
      .patch(at(shop))
      .send({ ...TERMS, countryFee: null })
      .expect(200);
    expect(await rateTo('TN-61', 'Sfax')).toBeUndefined();
  });

  it('is refused for a region the country does not have', async () => {
    for (const region of ['FR-IDF', null]) {
      const response = await shop.browser.patch(at(shop)).send({ ...TERMS, region });
      expect([response.status, problemSchema.parse(response.body).code]).toEqual([
        400,
        'unknown_region',
      ]);
    }
  });
});

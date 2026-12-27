import { accountExportSchema, problemSchema } from '@el-marchi/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp, type TestApp } from './support/app.js';
import { addCategory, addProduct, addShop } from './support/catalog.js';
import { mailOn, mailTo } from './support/mailbox.js';
import { addPerson, PASSWORD, signedIn } from './support/people.js';
import { runSql } from './support/postgres.js';

describe('what a person can do with their data', () => {
  let api: TestApp;

  beforeAll(async () => {
    api = await startTestApp({ env: { TRUST_PROXY: '1', ...mailOn() } });
  });

  afterAll(async () => {
    await api.close();
  });

  const signIn = async (email: string) => {
    const browser = api.browser();
    await browser.post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
    return browser;
  };
  const refusal = (response: { status: number; body: unknown }) => [
    response.status,
    problemSchema.parse(response.body).code,
  ];

  it('is to take all of it with them', async () => {
    const staff = await signedIn(api, await addPerson(api, 'manager'));
    const shop = await addShop(api);
    await runSql(api.database.url, 'update users set email_verified_at = now()');
    const product = await addProduct(shop, await addCategory(staff));
    const person = await addPerson(api);
    const browser = await signIn(person.email);
    await browser
      .post('/api/v1/cart/lines')
      .send({ productId: product.id, quantity: 1 })
      .expect(200);

    const response = await browser.get('/api/v1/me/export').expect(200);
    const all = accountExportSchema.parse(response.body);
    expect(all).toMatchObject({ account: { email: person.email }, cart: { count: 1 } });
    expect(all.sessions).toHaveLength(1);
    expect(all.activity.map(({ type }) => type)).toEqual(['signed_in']);
    expect(JSON.stringify(all)).not.toMatch(/password|token/i);
  });

  it('is to delete the account, and what can be told of them', async () => {
    const person = await addPerson(api);
    const browser = await signIn(person.email);
    await browser.post('/api/v1/me/delete').expect(204);

    await browser.get('/api/v1/me').expect(401);
    const again = await api.http
      .post('/api/v1/auth/login')
      .send({ email: person.email, password: PASSWORD });
    expect(refusal(again)).toEqual([401, 'invalid_credentials']);
    for (const table of ['sessions', 'credentials', 'user_roles', 'email_tokens', 'carts']) {
      const rows = await runSql(
        api.database.url,
        `select 1 from ${table} where user_id = '${person.id}'`,
      );
      expect(rows, table).toEqual([]);
    }
    const events = await runSql(
      api.database.url,
      `select ip, user_agent from auth_events where type = 'signed_in' and user_id is null`,
    );
    expect(events).toEqual([{ ip: null, user_agent: null }]);
    expect((await mailTo(person.email)).Text).toContain('Test Store');
  });

  it('is not to leave a store without an administrator, or a shop without an owner', async () => {
    const admin = await signedIn(api, await addPerson(api, 'admin'));
    expect(refusal(await admin.post('/api/v1/me/delete'))).toEqual([409, 'last_admin']);
    await admin.get('/api/v1/me').expect(200);

    const { browser } = await addShop(api);
    expect(refusal(await browser.post('/api/v1/me/delete'))).toEqual([409, 'owns_shop']);
    await browser.get('/api/v1/me').expect(200);
  });
});

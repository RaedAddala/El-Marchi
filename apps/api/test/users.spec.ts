import {
  authEventSchema,
  problemSchema,
  userSchema,
  type Page,
  type User,
} from '@el-marchi/contracts';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UsersService } from '../src/modules/identity/index.js';
import { ProblemException } from '../src/platform/http/problem.js';
import { startTestApp, type TestApp } from './support/app.js';
import { byCodeUnit } from './support/order.js';
import {
  addPerson,
  holding,
  newAddress,
  PASSWORD,
  sessionOf,
  signedIn,
  type Person,
} from './support/people.js';
import { runSql } from './support/postgres.js';

const NEW_PASSWORD = 'a carpet made of wool';

describe('accounts, as staff work with them', () => {
  let api: TestApp;
  let admin: Person;

  beforeAll(async () => {
    api = await startTestApp({ env: { TRUST_PROXY: '1' } });
    admin = await addPerson(api, 'admin');
  });

  afterAll(async () => {
    await api.close();
  });

  const asAdmin = () => signedIn(api, admin);
  const codeOf = (response: { body: unknown }): string => problemSchema.parse(response.body).code;
  const signIn = (person: Person, password: string) =>
    api
      .browser()
      .post('/api/v1/auth/login')
      .set('X-Forwarded-For', newAddress())
      .send({ email: person.email, password });

  describe('are listed', () => {
    const list = async (query: string): Promise<Page<User>> => {
      const response = await (await asAdmin()).get(`/api/v1/users?${query}`).expect(200);
      return response.body as Page<User>;
    };

    it('by role, by state and by text, in a chosen order', async () => {
      const seller = await addPerson(api, 'seller', 'customer');
      const off = await addPerson(api, 'seller');
      await runSql(api.database.url, `update users set status = 'disabled' where id = '${off.id}'`);

      const sellers = await list('role=seller&sort=email&order=asc');
      expect(sellers.items.map((user) => user.email)).toEqual(
        [seller.email, off.email].sort(byCodeUnit),
      );
      expect(sellers.items.map((user) => userSchema.parse(user).id)).toContain(seller.id);
      expect((await list('role=seller&status=disabled')).items.map((user) => user.id)).toEqual([
        off.id,
      ]);
      const found = await list(`q=${seller.email.slice(0, 20).toUpperCase()}`);
      expect(found).toMatchObject({ total: 1, items: [{ roles: ['customer', 'seller'] }] });
    });

    it('page by page', async () => {
      const first = await list('pageSize=1&page=1');
      const second = await list('pageSize=1&page=2');

      expect(first.items).toHaveLength(1);
      expect(first.total).toBeGreaterThan(1);
      expect(second.items[0]?.id).not.toBe(first.items[0]?.id);
    });

    it('without the birth date, which is the business of the person', async () => {
      const person = await addPerson(api);
      await runSql(
        api.database.url,
        `update users set birth_date = '1990-02-28' where id = '${person.id}'`,
      );

      const response = await (await asAdmin()).get(`/api/v1/users/${person.id}`).expect(200);

      expect(response.text).not.toContain('1990-02-28');
    });
  });

  describe('get other roles', () => {
    it('that hold from the next request on', async () => {
      const person = await addPerson(api);
      const browser = await signedIn(api, person);
      await browser.get('/api/v1/users').expect(403);

      const response = await (
        await asAdmin()
      )
        .patch(`/api/v1/users/${person.id}`)
        .send({ roles: ['manager', 'customer'] })
        .expect(200);

      expect(response.body).toMatchObject({ roles: ['customer', 'manager'] });
      await browser.get('/api/v1/users').expect(200);
    });

    it('and with a staff role, the shorter sessions of staff', async () => {
      const person = await addPerson(api);
      await sessionOf(api, person);

      await (
        await asAdmin()
      )
        .patch(`/api/v1/users/${person.id}`)
        .send({ roles: ['manager'] })
        .expect(200);

      const [session] = await runSql<{ idle: boolean; absolute: boolean }>(
        api.database.url,
        // A minute more: the clock of a virtual machine may be set back between the two readings.
        `select idle_expires_at <= now() + interval '12 hours 1 minute' as idle,
                absolute_expires_at <= now() + interval '7 days 1 minute' as absolute
         from sessions where user_id = '${person.id}'`,
      );
      expect(session).toEqual({ idle: true, absolute: true });
    });

    it.each([
      ['none', []],
      ['one twice', ['seller', 'seller']],
      ['one that does not exist', ['owner']],
    ])('but not %s', async (_which, roles) => {
      const person = await addPerson(api);

      await (await asAdmin()).patch(`/api/v1/users/${person.id}`).send({ roles }).expect(400);
    });
  });

  describe('are disabled', () => {
    it('which signs the person out everywhere until they are enabled again', async () => {
      const person = await addPerson(api);
      const token = await sessionOf(api, person);
      const browser = await asAdmin();

      const off = await browser.post(`/api/v1/users/${person.id}/disable`).expect(200);
      expect(off.body).toMatchObject({ status: 'disabled' });
      await holding(api, token).get('/api/v1/me').expect(401);
      await signIn(person, PASSWORD).expect(403);

      const on = await browser.post(`/api/v1/users/${person.id}/enable`).expect(200);
      expect(on.body).toMatchObject({ status: 'active' });
      await holding(api, token).get('/api/v1/me').expect(401);
      await signIn(person, PASSWORD).expect(200);
    });

    it('once', async () => {
      const person = await addPerson(api);
      const browser = await asAdmin();

      const early = await browser.post(`/api/v1/users/${person.id}/enable`).expect(409);
      const both = await Promise.all([
        browser.post(`/api/v1/users/${person.id}/disable`),
        browser.post(`/api/v1/users/${person.id}/disable`),
      ]);

      expect(codeOf(early)).toBe('invalid_transition');
      expect(both.map((answer) => answer.status).sort((a, b) => a - b)).toEqual([200, 409]);
    });
  });

  it('get a new password by hand, which signs the person out everywhere', async () => {
    const person = await addPerson(api);
    const token = await sessionOf(api, person);

    const response = await (
      await asAdmin()
    )
      .post(`/api/v1/users/${person.id}/reset-password`)
      .send({ newPassword: NEW_PASSWORD })
      .expect(200);

    expect(response.text).not.toContain(NEW_PASSWORD);
    await holding(api, token).get('/api/v1/me').expect(401);
    await signIn(person, PASSWORD).expect(401);
    await signIn(person, NEW_PASSWORD).expect(200);
  });

  it('are not found under an id nobody has', async () => {
    const browser = await asAdmin();
    const path = `/api/v1/users/${randomUUID()}`;

    await browser.get(path).expect(404);
    await browser
      .patch(path)
      .send({ roles: ['seller'] })
      .expect(404);
    await browser.post(`${path}/disable`).expect(404);
    await browser.post(`${path}/enable`).expect(404);
    await browser.post(`${path}/reset-password`).send({ newPassword: NEW_PASSWORD }).expect(404);
  });

  it('leave a record of what was done, to whom, by whom and from where', async () => {
    const person = await addPerson(api);
    const browser = await asAdmin();
    await browser
      .patch(`/api/v1/users/${person.id}`)
      .send({ roles: ['seller'] })
      .expect(200);
    await browser
      .post(`/api/v1/users/${person.id}/reset-password`)
      .send({ newPassword: NEW_PASSWORD })
      .expect(200);
    await browser.post(`/api/v1/users/${person.id}/disable`).expect(200);
    await browser.post(`/api/v1/users/${person.id}/enable`).expect(200);

    const response = await browser.get(`/api/v1/auth-events?userId=${person.id}`).expect(200);

    const { items } = response.body as Page<unknown>;
    const events = items.map((item) => authEventSchema.parse(item));
    expect(events.map((event) => event.type)).toEqual([
      'account_enabled',
      'account_disabled',
      'password_reset',
      'roles_changed',
    ]);
    for (const event of events) {
      expect(event).toMatchObject({
        user: { id: person.id, email: person.email },
        actor: { id: admin.id },
        address: admin.address,
      });
    }
    const resets = await browser
      .get(`/api/v1/auth-events?userId=${person.id}&type=password_reset`)
      .expect(200);
    expect(resets.body).toMatchObject({ total: 1 });
  });

  describe('always include somebody who can administer the store', () => {
    it('so an administrator cannot give up their own office', async () => {
      await addPerson(api, 'admin');
      const browser = await asAdmin();

      const demoted = await browser
        .patch(`/api/v1/users/${admin.id}`)
        .send({ roles: ['customer'] })
        .expect(409);
      const disabled = await browser.post(`/api/v1/users/${admin.id}/disable`).expect(409);

      expect([codeOf(demoted), codeOf(disabled)]).toEqual(['own_account', 'own_account']);
      await browser
        .patch(`/api/v1/users/${admin.id}`)
        .send({ roles: ['admin', 'seller'] })
        .expect(200);
    });

    it('also when two administrators demote each other at the same moment', async () => {
      const store = await startTestApp({ env: { TRUST_PROXY: '1' } });
      try {
        for (let round = 0; round < 5; round += 1) {
          await runSql(store.database.url, 'delete from users');
          const [one, two] = [await addPerson(store, 'admin'), await addPerson(store, 'admin')];
          const [asOne, asTwo] = [await signedIn(store, one), await signedIn(store, two)];

          await Promise.all([
            asOne.patch(`/api/v1/users/${two.id}`).send({ roles: ['customer'] }),
            asTwo.patch(`/api/v1/users/${one.id}`).send({ roles: ['customer'] }),
          ]);

          const left = await runSql(
            store.database.url,
            `select 1 from user_roles where role = 'admin'`,
          );
          expect(left).toHaveLength(1);
        }
      } finally {
        await store.close();
      }
    });
  });

  describe('start with an administrator from the environment', () => {
    const create = (email: string, password = PASSWORD) =>
      api.app.get(UsersService, { strict: false }).createFirstAdministrator(email, password);

    it('who can sign in, and is made once', async () => {
      const email = 'owner@example.test';

      expect(await create(email)).toBe('created');
      expect(await create(email, NEW_PASSWORD)).toBe('exists');

      const response = await api
        .browser()
        .post('/api/v1/auth/login')
        .set('X-Forwarded-For', newAddress())
        .send({ email, password: PASSWORD })
        .expect(200);
      expect(response.body).toMatchObject({ account: { roles: ['admin'] } });
    });

    it('but never by raising an account somebody made with that address', async () => {
      const person = await addPerson(api);

      await expect(create(person.email)).rejects.toThrow(/is not an administrator/);

      const [held] = await runSql<{ role: string }>(
        api.database.url,
        `select role from user_roles where user_id = '${person.id}'`,
      );
      expect(held?.role).toBe('customer');
    });

    it('and not with a password that holds the address', async () => {
      await expect(create('weak-owner@example.test', 'weak-owner@example.test')).rejects.toThrow(
        ProblemException,
      );
    });
  });
});

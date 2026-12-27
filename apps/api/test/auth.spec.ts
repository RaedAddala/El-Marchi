import {
  problemSchema,
  signInResultSchema,
  accountSchema,
  type Page,
  type Activity,
} from '@el-marchi/contracts';
import { argon2Sync, randomBytes } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Passwords } from '../src/modules/identity/auth/passwords.js';
import { startTestApp, type TestApp } from './support/app.js';
import { byCodeUnit } from './support/order.js';
import {
  addPerson,
  holding,
  newAddress,
  PASSWORD,
  sessionCookieOf,
  sessionOf,
  signedIn,
  type Person,
} from './support/people.js';
import { runSql } from './support/postgres.js';

const median = (values: number[]): number =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

describe('signing up, in and out', () => {
  let api: TestApp;

  beforeAll(async () => {
    api = await startTestApp({ env: { TRUST_PROXY: '1' } });
  });

  afterAll(async () => {
    await api.close();
  });

  const signUp = (body: object, address = newAddress()) =>
    api.browser().post('/api/v1/auth/signup').set('X-Forwarded-For', address).send(body);

  const signIn = (email: string, password: string, address = newAddress()) =>
    api
      .browser()
      .post('/api/v1/auth/login')
      .set('X-Forwarded-For', address)
      .send({ email, password });

  const codeOf = (response: { body: unknown }): string => problemSchema.parse(response.body).code;

  const hashOf = async (person: Pick<Person, 'id'>): Promise<string> => {
    const [row] = await runSql<{ password_hash: string }>(
      api.database.url,
      `select password_hash from credentials where user_id = '${person.id}'`,
    );
    return row?.password_hash ?? '';
  };

  const confirmedLongAgo = (person: Person) =>
    runSql(
      api.database.url,
      `update sessions set reauth_at = now() - interval '11 minutes' where user_id = '${person.id}'`,
    );

  describe('signing up', () => {
    it('creates a customer and signs them in', async () => {
      const browser = api.browser();
      const response = await browser
        .post('/api/v1/auth/signup')
        .set('X-Forwarded-For', newAddress())
        .set('X-Locale', 'ar')
        .send({ email: 'Amina@Example.test', password: PASSWORD, name: ' Amina ' })
        .expect(201);

      const { next, account } = signInResultSchema.parse(response.body);
      expect(next).toBe('done');
      expect(account).toMatchObject({
        email: 'amina@example.test',
        name: 'Amina',
        locale: 'ar',
        roles: ['customer'],
      });
      const own = await browser.get('/api/v1/me').expect(200);
      expect(own.body).toEqual(account);
      const activity = await browser.get('/api/v1/me/activity').expect(200);
      expect(activity.body).toMatchObject({ total: 1, items: [{ type: 'signed_up' }] });
    });

    it('gives nobody a role they ask for', async () => {
      const response = await signUp({
        email: 'climber@example.test',
        password: PASSWORD,
        name: 'Climber',
        roles: ['admin'],
        status: 'active',
      }).expect(201);

      expect(response.body).toMatchObject({ account: { roles: ['customer'] } });
    });

    it('stores the password as an argon2id hash with its cost', async () => {
      const response = await signUp({ email: 'h@example.test', password: PASSWORD, name: 'H' });

      const { account } = signInResultSchema.parse(response.body);
      expect(await hashOf({ id: account?.id ?? '' })).toMatch(
        /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/,
      );
    });

    it('refuses an address that has an account, however it is written', async () => {
      const person = await addPerson(api);

      const response = await signUp({
        email: person.email.toUpperCase(),
        password: PASSWORD,
        name: 'Second',
      }).expect(409);

      expect(codeOf(response)).toBe('email_taken');
      expect(sessionCookieOf(response)).toBeUndefined();
    });

    it('creates one account when the same address signs up twice at once', async () => {
      const body = { email: 'twice@example.test', password: PASSWORD, name: 'Twice' };

      const answers = await Promise.all([signUp(body), signUp(body), signUp(body)]);

      expect(answers.map((answer) => answer.status).sort((a, b) => a - b)).toEqual([201, 409, 409]);
    });

    it.each([
      ['is too short', 'brass lamp', 'too_small'],
      ['holds the email address', 'my-weak@example.test-1', 'contains_email'],
    ])('refuses a password that %s', async (_why, password, code) => {
      const response = await signUp({ email: 'weak@example.test', password, name: 'W' }).expect(
        400,
      );

      expect(problemSchema.parse(response.body).errors).toEqual([
        expect.objectContaining({ path: 'password', in: 'body', code }),
      ]);
      expect(response.text).not.toContain(password);
    });

    it('is limited for each address', async () => {
      const address = newAddress();
      const person = await addPerson(api);
      const body = { email: person.email, password: PASSWORD, name: 'Curious' };
      const answers = [];
      for (let asked = 0; asked < 21; asked += 1) answers.push(await signUp(body, address));

      expect(answers.slice(0, 20).every((answer) => answer.status === 409)).toBe(true);
      expect(answers.at(-1)?.status).toBe(429);
    });
  });

  describe('signing in', () => {
    it('answers with the account, and records from where', async () => {
      const person = await addPerson(api, 'seller', 'customer');

      const response = await signIn(person.email, PASSWORD, person.address).expect(200);

      expect(signInResultSchema.parse(response.body)).toMatchObject({
        next: 'done',
        account: { id: person.id },
      });
      expect(signInResultSchema.parse(response.body).account).toMatchObject({
        roles: ['customer', 'seller'],
      });
      const browser = await signedIn(api, person);
      const activity = await browser.get('/api/v1/me/activity').expect(200);
      expect((activity.body as Page<Activity>).items).toEqual([
        expect.objectContaining({ type: 'signed_in', address: person.address }),
      ]);
    });

    it('writes an address the way people know it', async () => {
      const person = await addPerson(api);
      await api
        .browser()
        .post('/api/v1/auth/login')
        .send({ email: person.email, password: PASSWORD })
        .expect(200);

      const sessions = await (await signedIn(api, person)).get('/api/v1/me/sessions').expect(200);

      expect(sessions.body).toMatchObject({
        items: expect.arrayContaining([
          expect.objectContaining({ address: '127.0.0.1' }),
        ]) as unknown,
      });
    });

    it('replaces the session the browser had, and never keeps its token', async () => {
      const person = await addPerson(api);
      const before = await sessionOf(api, person);

      const response = await holding(api, before)
        .post('/api/v1/auth/login')
        .send({ email: person.email, password: PASSWORD })
        .expect(200);

      const after = sessionCookieOf(response)?.value ?? '';
      expect(after).not.toBe(before);
      await holding(api, before).get('/api/v1/me').expect(401);
      await holding(api, after).get('/api/v1/me').expect(200);
    });

    it('does not take a token the browser brought along', async () => {
      const person = await addPerson(api);
      const planted = 'A'.repeat(43);

      const response = await holding(api, planted)
        .post('/api/v1/auth/login')
        .send({ email: person.email, password: PASSWORD })
        .expect(200);

      expect(sessionCookieOf(response)?.value).not.toBe(planted);
      await holding(api, planted).get('/api/v1/me').expect(401);
    });

    it('gives the same answer to a wrong password and to an address nobody has', async () => {
      const person = await addPerson(api);

      const wrong = await signIn(person.email, 'not the password').expect(401);
      const unknown = await signIn('nobody@example.test', 'not the password').expect(401);

      const comparable = ({ body }: { body: unknown }) => ({
        ...(body as object),
        requestId: undefined,
      });
      expect(comparable(wrong)).toEqual(comparable(unknown));
      expect(codeOf(wrong)).toBe('invalid_credentials');
      expect(Object.keys(wrong.headers).sort(byCodeUnit)).toEqual(
        Object.keys(unknown.headers).sort(byCodeUnit),
      );
    });

    it('takes as long for an address nobody has as for a wrong password', async () => {
      const timed = async (email: string): Promise<number> => {
        const start = performance.now();
        await signIn(email, 'not the password').expect(401);
        return performance.now() - start;
      };
      const known: number[] = [];
      const unknown: number[] = [];
      for (let round = 0; round < 9; round += 1) {
        known.push(await timed((await addPerson(api)).email));
        unknown.push(await timed(`nobody-${round}@example.test`));
      }

      const ratio = median(known) / median(unknown);
      expect(ratio).toBeGreaterThan(0.6);
      expect(ratio).toBeLessThan(1.7);
    });

    it('tells the owner, and only with the right password, that the account is disabled', async () => {
      const person = await addPerson(api);
      await runSql(
        api.database.url,
        `update users set status = 'disabled' where id = '${person.id}'`,
      );

      const right = await signIn(person.email, PASSWORD).expect(403);
      const wrong = await signIn(person.email, 'not the password').expect(401);

      expect(codeOf(right)).toBe('account_disabled');
      expect(sessionCookieOf(right)).toBeUndefined();
      expect(codeOf(wrong)).toBe('invalid_credentials');
    });

    it('is refused when the password is changed while it is being checked', async () => {
      const person = await addPerson(api);
      const changed = await new Passwords().hash('a carpet made of wool');
      const other = new pg.Client({ connectionString: api.database.url });
      await other.connect();
      try {
        await other.query('begin');
        await other.query('update credentials set password_hash = $1 where user_id = $2', [
          changed,
          person.id,
        ]);
        const asked = signIn(person.email, PASSWORD).then((response) => response);
        await expect
          .poll(
            async () =>
              (
                await runSql(
                  api.database.url,
                  `select 1 from pg_stat_activity
                   where datname = current_database() and wait_event_type = 'Lock'`,
                )
              ).length,
            { timeout: 10_000, interval: 20 },
          )
          .toBe(1);
        await other.query('commit');

        expect((await asked).status).toBe(401);
        expect(await hashOf(person)).toBe(changed);
      } finally {
        await other.end();
      }
    });

    it('makes an old hash again with the cost of today', async () => {
      const person = await addPerson(api);
      const salt = randomBytes(16);
      const hash = argon2Sync('argon2id', {
        message: PASSWORD,
        nonce: salt,
        tagLength: 32,
        memory: 8192,
        passes: 1,
        parallelism: 1,
      });
      const text = (bytes: Buffer) => bytes.toString('base64').replaceAll('=', '');
      await runSql(
        api.database.url,
        `update credentials set password_hash = '$argon2id$v=19$m=8192,t=1,p=1$${text(salt)}$${text(hash)}'
         where user_id = '${person.id}'`,
      );

      await signIn(person.email, PASSWORD).expect(200);

      expect(await hashOf(person)).toContain('$m=19456,t=2,p=1$');
      await signIn(person.email, PASSWORD).expect(200);
    });
  });

  describe('guessing a password', () => {
    it('has to wait after five wrong ones, for every account alike', async () => {
      const person = await addPerson(api);
      for (const email of [person.email, 'no-such-account@example.test']) {
        const answers = [];
        for (let guess = 0; guess < 6; guess += 1) {
          answers.push(await signIn(email, `wrong password ${guess}`));
        }

        expect(answers.map((answer) => answer.status)).toEqual([401, 401, 401, 401, 401, 429]);
        const refused = answers.at(-1);
        expect(codeOf(refused ?? { body: undefined })).toBe('too_many_requests');
        const seconds = Number((refused?.headers as Record<string, string>)['retry-after']);
        expect(seconds).toBeGreaterThan(20);
        expect(seconds).toBeLessThanOrEqual(30);
      }
      // The right password waits as well: the answer would otherwise tell it apart.
      await signIn(person.email, PASSWORD).expect(429);
    });

    it('does not get more tries by sending them all at once', async () => {
      const person = await addPerson(api);

      const answers = await Promise.all(
        Array.from({ length: 15 }, (_, guess) => signIn(person.email, `wrong password ${guess}`)),
      );

      expect(answers.filter((answer) => answer.status === 401)).toHaveLength(5);
      expect(answers.filter((answer) => answer.status === 429)).toHaveLength(10);
    });

    it('does not keep the owner out where they signed in before', async () => {
      const person = await addPerson(api);
      await signIn(person.email, PASSWORD, person.address).expect(200);
      for (let guess = 0; guess < 6; guess += 1) {
        await signIn(person.email, `wrong password ${guess}`);
      }

      await signIn(person.email, PASSWORD).expect(429);
      await signIn(person.email, PASSWORD, person.address).expect(200);
    });

    it('is slowed down for an address that tries many accounts', async () => {
      const address = newAddress();
      const answers = [];
      for (let guess = 0; guess < 21; guess += 1) {
        answers.push(await signIn(`someone-${guess}@example.test`, 'wrong password', address));
      }

      expect(answers.slice(0, 20).every((answer) => answer.status === 401)).toBe(true);
      expect(answers.at(-1)?.status).toBe(429);
    });

    it('counts the addresses of one IPv6 connection together', async () => {
      for (let guess = 0; guess < 20; guess += 1) {
        const from = `2001:db8:5:5::${guess + 1}`;
        await signIn(`neighbour-${guess}@example.test`, 'wrong password', from).expect(401);
      }

      await signIn('one-more@example.test', 'wrong password', '2001:db8:5:5:ffff::1').expect(429);
      await signIn('one-more@example.test', 'wrong password', '2001:db8:5:6::1').expect(401);
    });

    it('is slowed down in the same way by asking to confirm it', async () => {
      const person = await addPerson(api);
      const token = await sessionOf(api, person);
      const guess = () =>
        holding(api, token).post('/api/v1/auth/confirm-password').send({ password: 'wrong one' });
      for (let count = 0; count < 5; count += 1) await guess().expect(403);

      await guess().expect(429);
    });
  });

  describe('signing out', () => {
    it('ends the session of this device only', async () => {
      const person = await addPerson(api);
      const phone = await sessionOf(api, person);
      const laptop = await sessionOf(api, person);

      const response = await holding(api, laptop).post('/api/v1/auth/logout').expect(204);

      expect(sessionCookieOf(response)?.value).toBe('');
      await holding(api, laptop).get('/api/v1/me').expect(401);
      await holding(api, phone).get('/api/v1/me').expect(200);
    });

    it('ends every session when asked to', async () => {
      const person = await addPerson(api);
      const phone = await sessionOf(api, person);
      const laptop = await sessionOf(api, person);

      const response = await holding(api, laptop).post('/api/v1/auth/logout-all').expect(204);

      expect(sessionCookieOf(response)?.value).toBe('');
      await holding(api, laptop).get('/api/v1/me').expect(401);
      await holding(api, phone).get('/api/v1/me').expect(401);
    });
  });

  describe('changing the password', () => {
    const NEW_PASSWORD = 'a carpet made of wool';

    it('signs out the other devices and leaves only the new password', async () => {
      const person = await addPerson(api);
      const phone = await sessionOf(api, person);
      const laptop = await sessionOf(api, person);

      await holding(api, laptop)
        .post('/api/v1/auth/password')
        .send({ newPassword: NEW_PASSWORD })
        .expect(204);

      await holding(api, phone).get('/api/v1/me').expect(401);
      await holding(api, laptop).get('/api/v1/me').expect(200);
      await signIn(person.email, PASSWORD).expect(401);
      await signIn(person.email, NEW_PASSWORD).expect(200);
      const activity = await holding(api, laptop).get('/api/v1/me/activity').expect(200);
      expect((activity.body as Page<Activity>).items.map((event) => event.type)).toEqual([
        'signed_in',
        'sign_in_failed',
        'password_changed',
      ]);
    });

    it('asks for the old one again when it was given long ago', async () => {
      const person = await addPerson(api);
      const browser = await signedIn(api, person);
      await confirmedLongAgo(person);
      const change = () =>
        browser.post('/api/v1/auth/password').send({ newPassword: NEW_PASSWORD });

      expect(codeOf(await change().expect(403))).toBe('recent_auth_required');
      const wrong = await browser
        .post('/api/v1/auth/confirm-password')
        .send({ password: 'not the password' })
        .expect(403);
      expect(codeOf(wrong)).toBe('invalid_credentials');
      await change().expect(403);

      await browser.post('/api/v1/auth/confirm-password').send({ password: PASSWORD }).expect(204);
      await change().expect(204);
    });

    it('holds the new one to the same rules', async () => {
      const person = await addPerson(api);
      const browser = await signedIn(api, person);

      const response = await browser
        .post('/api/v1/auth/password')
        .send({ newPassword: `my-${person.email}` })
        .expect(400);

      expect(problemSchema.parse(response.body).errors).toEqual([
        { path: 'newPassword', in: 'body', code: 'contains_email' },
      ]);
    });
  });

  describe('the own account', () => {
    it('changes only in the fields that are sent', async () => {
      const browser = await signedIn(api, await addPerson(api));
      const before = accountSchema.parse((await browser.get('/api/v1/me').expect(200)).body);

      const filled = await browser
        .patch('/api/v1/me')
        .send({ phone: '+21612345678', birthDate: '1990-02-28', locale: 'ar' })
        .expect(200);
      expect(accountSchema.parse(filled.body)).toMatchObject({
        name: before.name,
        phone: '+21612345678',
        birthDate: '1990-02-28',
        locale: 'ar',
      });

      const cleared = await browser.patch('/api/v1/me').send({ phone: null }).expect(200);
      expect(cleared.body).toMatchObject({ phone: null, birthDate: '1990-02-28' });
    });

    it('does not change in its email address, roles or state', async () => {
      const person = await addPerson(api);
      const browser = await signedIn(api, person);

      const response = await browser
        .patch('/api/v1/me')
        .send({ email: 'other@example.test', roles: ['admin'], status: 'disabled', id: 'x' })
        .expect(200);

      expect(response.body).toMatchObject({ id: person.id, email: person.email });
      expect(response.body).toMatchObject({ roles: ['customer'] });
    });

    it('takes only a language of the store', async () => {
      const browser = await signedIn(api, await addPerson(api));

      const response = await browser.patch('/api/v1/me').send({ locale: 'de' }).expect(400);

      expect(problemSchema.parse(response.body).errors).toEqual([
        { path: 'locale', in: 'body', code: 'invalid_value' },
      ]);
    });
  });
});

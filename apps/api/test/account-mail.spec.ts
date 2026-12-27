import { problemSchema, signInResultSchema } from '@el-marchi/contracts';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp, type TestApp } from './support/app.js';
import { mailOn, mailsTo, mailTo, tokenIn } from './support/mailbox.js';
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

const NEW_PASSWORD = 'a carpet made of wool';
const newEmail = (): string => `${randomUUID()}@example.test`;
const codeOf = (response: { body: unknown }): string => problemSchema.parse(response.body).code;

describe('accounts in a store with mail', () => {
  let api: TestApp;

  beforeAll(async () => {
    api = await startTestApp({ env: { TRUST_PROXY: '1', ...mailOn() } });
  });

  afterAll(async () => {
    await api.close();
  });

  const post = (path: string, body: object, address = newAddress()) =>
    api.browser().post(`/api/v1/auth/${path}`).set('X-Forwarded-For', address).send(body);

  const signIn = (email: string, password: string, address?: string) =>
    post('login', { email, password }, address);

  const isVerified = async (email: string): Promise<boolean> => {
    const [row] = await runSql<{ verified: boolean }>(
      api.database.url,
      `select email_verified_at is not null as verified from users where email = '${email}'`,
    );
    return row?.verified ?? false;
  };

  const outdateLinksOf = (person: Person) =>
    runSql(
      api.database.url,
      `update email_tokens set expires_at = now() - interval '1 second' where user_id = '${person.id}'`,
    );

  const requestReset = async (person: Person, count = 1): Promise<string> => {
    await post('forgot-password', { email: person.email }).expect(204);
    return tokenIn(await mailTo(person.email, count));
  };

  it('says in the public configuration that it has mail', async () => {
    const response = await api.http.get('/api/v1/config').expect(200);

    expect(response.body).toMatchObject({ mailEnabled: true, twoFactor: 'off' });
  });

  describe('signing up', () => {
    it('sends a link that proves the address, in the language of the page', async () => {
      const email = newEmail();
      const response = await api
        .browser()
        .post('/api/v1/auth/signup')
        .set('X-Forwarded-For', newAddress())
        .set('X-Locale', 'ar')
        .send({ email, password: PASSWORD, name: 'Amina <b>' })
        .expect(201);

      expect(signInResultSchema.parse(response.body)).toEqual({
        next: 'confirm_email',
        account: null,
      });
      expect(sessionCookieOf(response)).toBeUndefined();
      const mail = await mailTo(email);
      expect(mail.Subject).toBe('أكّد بريدك الإلكتروني');
      expect(mail.From).toMatchObject({ Name: 'Test Store', Address: 'shop@example.test' });
      expect(mail.Text).toContain('http://localhost:4200/ar/confirm-email#token=');
      expect(mail.Text).toContain('30 دقيقة');
      expect(mail.HTML).toContain('dir="rtl"');
      expect(mail.HTML).toContain('Amina &lt;b&gt;');

      expect(await isVerified(email)).toBe(false);
      await post('confirm-email', { token: tokenIn(mail) }).expect(204);
      expect(await isVerified(email)).toBe(true);
      const signedInNow = signInResultSchema.parse((await signIn(email, PASSWORD)).body);
      expect(signedInNow.account).toMatchObject({ emailVerified: true, locale: 'ar' });
    });

    it('answers alike for an address that has an account, and tells its owner', async () => {
      const person = await addPerson(api);

      const taken = await post('signup', { email: person.email, password: PASSWORD, name: 'X' });
      const free = await post('signup', { email: newEmail(), password: PASSWORD, name: 'X' });

      expect(taken.status).toBe(free.status);
      expect(taken.body).toEqual(free.body);
      expect(Object.keys(taken.headers)).toEqual(Object.keys(free.headers));
      expect((await mailTo(person.email)).Subject).toBe('Vous avez déjà un compte');
      await signIn(person.email, PASSWORD).expect(200);
    });

    it('sends the link again when asked to, but does not fill the mailbox', async () => {
      const person = await addPerson(api);
      const browser = await signedIn(api, person);
      const ask = () => browser.post('/api/v1/me/email/verification').send({}).expect(204);
      expect((await browser.get('/api/v1/me')).body).toMatchObject({ emailVerified: false });

      for (let asked = 1; asked <= 3; asked += 1) {
        await ask();
        await mailTo(person.email, asked);
      }
      await ask();
      await post('forgot-password', { email: person.email }).expect(204);
      const last = await mailTo(person.email, 4);

      expect(last.Subject).toBe('Choisissez un nouveau mot de passe');
      const [first] = await mailsTo(person.email);
      if (first) await post('confirm-email', { token: tokenIn(first) }).expect(204);
      expect((await browser.get('/api/v1/me')).body).toMatchObject({ emailVerified: true });
    });
  });

  describe('a forgotten password', () => {
    it('is replaced with the link, which signs out every device', async () => {
      const person = await addPerson(api);
      const phone = await sessionOf(api, person);

      const token = await requestReset(person);
      await post('reset-password', { token, newPassword: NEW_PASSWORD }).expect(204);

      await holding(api, phone).get('/api/v1/me').expect(401);
      await signIn(person.email, PASSWORD).expect(401);
      await signIn(person.email, NEW_PASSWORD).expect(200);
      expect(await isVerified(person.email)).toBe(true);
      expect((await mailTo(person.email, 2)).Subject).toBe('Votre mot de passe a été modifié');
    });

    it('takes a link once, even when it is used twice at the same moment', async () => {
      const person = await addPerson(api);
      const token = await requestReset(person);

      const answers = await Promise.all([
        post('reset-password', { token, newPassword: NEW_PASSWORD }),
        post('reset-password', { token, newPassword: 'another carpet of wool' }),
      ]);

      expect(answers.map(({ status }) => status).sort((a, b) => a - b)).toEqual([204, 400]);
      const again = await post('reset-password', { token, newPassword: NEW_PASSWORD }).expect(400);
      expect(codeOf(again)).toBe('invalid_token');
    });

    it('does not take a link that is too old, or meant for something else', async () => {
      const person = await addPerson(api);
      const token = await requestReset(person);

      expect(codeOf(await post('confirm-email', { token }).expect(400))).toBe('invalid_token');
      await outdateLinksOf(person);
      const late = await post('reset-password', { token, newPassword: NEW_PASSWORD }).expect(400);
      expect(codeOf(late)).toBe('invalid_token');
      await signIn(person.email, PASSWORD).expect(200);
    });

    it('keeps the link good when the new password is refused', async () => {
      const person = await addPerson(api);
      const token = await requestReset(person);

      await post('reset-password', { token, newPassword: `my-${person.email}` }).expect(400);
      await post('reset-password', { token, newPassword: NEW_PASSWORD }).expect(204);
    });

    it('answers alike for an address nobody has', async () => {
      const person = await addPerson(api);

      const known = await post('forgot-password', { email: person.email });
      const unknown = await post('forgot-password', { email: newEmail() });

      expect([known.status, unknown.status]).toEqual([204, 204]);
      expect(Object.keys(known.headers)).toEqual(Object.keys(unknown.headers));
    });

    it('stores neither the link nor what it is made of', async () => {
      const person = await addPerson(api);
      const token = await requestReset(person);

      const jobs = await runSql(
        api.database.url,
        'select data::text, output::text from pgboss.job',
      );
      const tokens = await runSql(api.database.url, 'select * from email_tokens');

      expect(JSON.stringify(jobs)).toContain(person.email);
      expect(JSON.stringify([jobs, tokens])).not.toContain(token);
    });
  });

  describe('changing the email address', () => {
    const askToChange = async (person: Person, email: string) =>
      (await signedIn(api, person)).post('/api/v1/me/email').send({ newEmail: email }).expect(204);

    it('happens when the new address is confirmed, and the old one is told', async () => {
      const person = await addPerson(api);
      const email = newEmail();
      await askToChange(person, email);
      const mail = await mailTo(email);
      expect(mail.Subject).toBe('Confirmez votre nouvelle adresse');
      await signIn(person.email, PASSWORD).expect(200);

      await post('confirm-email', { token: tokenIn(mail) }).expect(204);

      await signIn(person.email, PASSWORD).expect(401);
      const { account } = signInResultSchema.parse((await signIn(email, PASSWORD)).body);
      expect(account).toMatchObject({ email, emailVerified: true });
      expect((await mailTo(person.email)).Subject).toBe('Votre adresse e-mail a été modifiée');
    });

    it('does not say that the new address has an account', async () => {
      const person = await addPerson(api);
      const other = await addPerson(api);

      await askToChange(person, other.email);

      const mail = await mailTo(other.email);
      expect(mail.Subject).toBe('Vous avez déjà un compte');
      expect(mail.Text).not.toContain('#token=');
    });

    it('is taken back by a new password', async () => {
      const person = await addPerson(api);
      const email = newEmail();
      await askToChange(person, email);
      const stolen = tokenIn(await mailTo(email));

      const token = await requestReset(person);
      await post('reset-password', { token, newPassword: NEW_PASSWORD }).expect(204);

      expect(codeOf(await post('confirm-email', { token: stolen }).expect(400))).toBe(
        'invalid_token',
      );
      await signIn(person.email, NEW_PASSWORD).expect(200);
    });

    it('makes the links sent to the old address useless', async () => {
      const person = await addPerson(api);
      const reset = await requestReset(person);
      const email = newEmail();
      await askToChange(person, email);
      await post('confirm-email', { token: tokenIn(await mailTo(email)) }).expect(204);

      await post('reset-password', { token: reset, newPassword: NEW_PASSWORD }).expect(400);
      await signIn(email, PASSWORD).expect(200);
    });

    it('fails when somebody took the address meanwhile', async () => {
      const person = await addPerson(api);
      const email = newEmail();
      await askToChange(person, email);
      const token = tokenIn(await mailTo(email));
      await runSql(
        api.database.url,
        `insert into users (email, name, locale) values ('${email}', 'Faster', 'fr')`,
      );

      expect(codeOf(await post('confirm-email', { token }).expect(409))).toBe('email_taken');
    });
  });

  describe('a notice', () => {
    it('goes out when someone signs in from a new address, and only then', async () => {
      const person = await addPerson(api);
      await signIn(person.email, PASSWORD, person.address).expect(200);
      await signIn(person.email, PASSWORD, person.address).expect(200);
      const elsewhere = newAddress();

      await signIn(person.email, PASSWORD, elsewhere).expect(200);

      const mail = await mailTo(person.email);
      expect(mail.Subject).toBe('Nouvelle connexion à votre compte');
      expect(mail.Text).toContain(elsewhere);
      expect(await mailsTo(person.email)).toHaveLength(1);
    });

    it('goes out when the password is changed', async () => {
      const person = await addPerson(api);
      const browser = await signedIn(api, person);

      await browser.post('/api/v1/auth/password').send({ newPassword: NEW_PASSWORD }).expect(204);

      expect((await mailTo(person.email)).Subject).toBe('Votre mot de passe a été modifié');
    });

    it('does not name the administrator’s address when they set a password', async () => {
      const person = await addPerson(api);
      const admin = await addPerson(api, 'admin');

      await (
        await signedIn(api, admin)
      )
        .post(`/api/v1/users/${person.id}/reset-password`)
        .send({ newPassword: NEW_PASSWORD })
        .expect(200);

      const mail = await mailTo(person.email);
      expect(mail.Subject).toBe('Votre mot de passe a été modifié');
      expect(mail.Text).not.toContain(admin.address);
    });

    it('goes out when a replaced token is used again', async () => {
      const person = await addPerson(api);
      const stolen = await sessionOf(api, person);
      const age = `update sessions set rotated_at = now() - interval '2 hours', received_at = now() - interval '2 hours' where user_id = '${person.id}'`;
      await runSql(api.database.url, age);
      const renewed = sessionCookieOf(await holding(api, stolen).get('/api/v1/me'))?.value ?? '';
      await holding(api, renewed).get('/api/v1/me').expect(200);
      await runSql(api.database.url, age);

      await holding(api, stolen).get('/api/v1/me').expect(401);

      expect((await mailTo(person.email)).Subject).toBe(
        'Nous avons déconnecté un de vos appareils',
      );
    });
  });
});

describe('accounts in a store without mail', () => {
  let api: TestApp;

  beforeAll(async () => {
    api = await startTestApp({ env: { TRUST_PROXY: '1' } });
  });

  afterAll(async () => {
    await api.close();
  });

  it('refuses what needs mail, and says why', async () => {
    const browser = await signedIn(api, await addPerson(api, 'admin'));
    const refused = [
      await browser.post('/api/v1/auth/forgot-password').send({ email: newEmail() }),
      await browser.post('/api/v1/me/email').send({ newEmail: newEmail() }),
      await browser.post('/api/v1/me/email/verification').send({}),
      await browser.patch('/api/v1/settings/security').send({ twoFactor: 'optional' }),
    ];

    expect(refused.map((response) => [response.status, codeOf(response)])).toEqual(
      refused.map(() => [409, 'mail_disabled']),
    );
    const own = await browser.post('/api/v1/me/two-factor').send({ enabled: true }).expect(409);
    expect(codeOf(own)).toBe('two_factor_unavailable');
  });

  it('counts every address as confirmed', async () => {
    const browser = await signedIn(api, await addPerson(api));

    const response = await browser.get('/api/v1/me').expect(200);

    expect(response.body).toMatchObject({ emailVerified: true, twoFactorEnabled: false });
  });
});

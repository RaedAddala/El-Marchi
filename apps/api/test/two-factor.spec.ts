import { problemSchema, signInResultSchema, type TwoFactorMode } from '@el-marchi/contracts';
import { PinoLogger } from 'nestjs-pino';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { startTestApp, type TestApp } from './support/app.js';
import { codeIn, mailOn, mailsTo, mailTo } from './support/mailbox.js';
import {
  addPerson,
  holding,
  newAddress,
  PASSWORD,
  signedIn,
  type Person,
} from './support/people.js';
import { createTestDatabase, runSql } from './support/postgres.js';

const codeOf = (response: { body: unknown }): string => problemSchema.parse(response.body).code;

describe('the code at sign-in', () => {
  let api: TestApp;
  let admin: Person;

  beforeAll(async () => {
    api = await startTestApp({ env: { TRUST_PROXY: '1', ...mailOn() } });
    admin = await verified('admin');
  });

  afterAll(async () => {
    await api.close();
  });

  const verified = async (...roles: Parameters<typeof addPerson>[1][]): Promise<Person> => {
    const person = await addPerson(api, ...roles);
    await runSql(
      api.database.url,
      `update users set email_verified_at = now() where id = '${person.id}'`,
    );
    return person;
  };

  const setMode = async (twoFactor: TwoFactorMode) =>
    (await signedIn(api, admin)).patch('/api/v1/settings/security').send({ twoFactor });

  const choose = async (person: Person, enabled: boolean) =>
    (await signedIn(api, person)).post('/api/v1/me/two-factor').send({ enabled });

  const begin = async (person: Person, address = newAddress()) => {
    const browser = api.browser().set('X-Forwarded-For', address);
    const response = await browser
      .post('/api/v1/auth/login')
      .send({ email: person.email, password: PASSWORD })
      .expect(200);
    return { browser, next: signInResultSchema.parse(response.body).next };
  };

  const wrong = (code: string): string => (code === '000000' ? '111111' : '000000');

  describe('when the store leaves it to each person', () => {
    beforeEach(async () => {
      expect((await setMode('optional')).status).toBe(200);
    });

    it('is asked of those who chose it, and completes the sign-in', async () => {
      const person = await verified();
      expect((await begin(person)).next).toBe('done');
      expect((await choose(person, true)).body).toMatchObject({ twoFactorEnabled: true });
      expect((await mailTo(person.email)).Subject).toBe('Les codes de connexion sont activés');

      const { browser, next } = await begin(person);
      expect(next).toBe('enter_code');
      await browser.get('/api/v1/me').expect(401);
      const mail = await mailTo(person.email, 2);
      expect(mail.Subject).toBe('Votre code de connexion');
      expect(mail.Subject).not.toMatch(/\d/);

      const done = await browser
        .post('/api/v1/auth/two-factor/verify')
        .send({ code: codeIn(mail) })
        .expect(200);

      expect(signInResultSchema.parse(done.body)).toMatchObject({
        next: 'done',
        account: { id: person.id },
      });
      await browser.get('/api/v1/me').expect(200);
      await browser
        .post('/api/v1/auth/two-factor/verify')
        .send({ code: codeIn(mail) })
        .expect(401);
    });

    it('is of no use in another browser', async () => {
      const person = await verified();
      await choose(person, true);
      await begin(person);
      const code = codeIn(await mailTo(person.email, 2));

      const response = await holding(api, 'nothing')
        .post('/api/v1/auth/two-factor/verify')
        .send({ code })
        .expect(401);

      expect(codeOf(response)).toBe('challenge_expired');
    });

    it('ends the sign-in after five wrong ones', async () => {
      const person = await verified();
      await choose(person, true);
      const { browser } = await begin(person);
      const code = codeIn(await mailTo(person.email, 2));
      const guess = (given: string) =>
        browser.post('/api/v1/auth/two-factor/verify').send({ code: given });

      const answers = [];
      for (let count = 0; count < 5; count += 1) answers.push(codeOf(await guess(wrong(code))));

      expect(answers).toEqual([...Array<string>(4).fill('invalid_code'), 'challenge_expired']);
      expect(codeOf(await guess(code).expect(401))).toBe('challenge_expired');
      const again = await begin(person);
      await mailTo(person.email, 3);
      await again.browser
        .post('/api/v1/auth/two-factor/verify')
        .send({ code: '123456' })
        .expect(429);
    });

    it('does not allow more guesses when they are sent together', async () => {
      const person = await verified();
      await choose(person, true);
      const { browser } = await begin(person);
      const code = codeIn(await mailTo(person.email, 2));

      const answers = await Promise.all(
        Array.from({ length: 12 }, () =>
          browser.post('/api/v1/auth/two-factor/verify').send({ code: wrong(code) }),
        ),
      );

      const looked = answers.filter((answer) => codeOf(answer) === 'invalid_code');
      expect(looked.length).toBeLessThanOrEqual(4);
      const [events] = await runSql<{ failed: number }>(
        api.database.url,
        `select count(*)::int as failed from auth_events
         where type = 'two_factor_failed' and user_id = '${person.id}'`,
      );
      expect(events?.failed).toBe(5);
    });

    it('runs out after ten minutes', async () => {
      const person = await verified();
      await choose(person, true);
      const { browser } = await begin(person);
      const code = codeIn(await mailTo(person.email, 2));
      const [row] = await runSql<{ minutes: number }>(
        api.database.url,
        `select round(extract(epoch from expires_at - last_sent_at) / 60)::int as minutes
         from two_factor_challenges where user_id = '${person.id}'`,
      );
      expect(row?.minutes).toBe(10);
      await runSql(
        api.database.url,
        `update two_factor_challenges set expires_at = now() where user_id = '${person.id}'`,
      );

      const late = await browser.post('/api/v1/auth/two-factor/verify').send({ code }).expect(401);

      expect(codeOf(late)).toBe('challenge_expired');
    });

    it('is sent again after a minute at the earliest, and replaces the one before', async () => {
      const person = await verified();
      await choose(person, true);
      const { browser } = await begin(person);
      const first = codeIn(await mailTo(person.email, 2));
      const resend = () => browser.post('/api/v1/auth/two-factor/resend').send({});

      const soon = await resend().expect(429);
      expect(Number((soon.headers as Record<string, string>)['retry-after'])).toBeLessThanOrEqual(
        60,
      );
      const aMinuteLater = () =>
        runSql(
          api.database.url,
          `update two_factor_challenges set last_sent_at = now() - interval '61 seconds'
           where user_id = '${person.id}'`,
        );
      await aMinuteLater();
      await resend().expect(204);
      const second = codeIn(await mailTo(person.email, 3));

      if (first !== second) {
        await browser.post('/api/v1/auth/two-factor/verify').send({ code: first }).expect(401);
      }
      for (let sent = 4; sent <= 5; sent += 1) {
        await aMinuteLater();
        await resend().expect(204);
        await mailTo(person.email, sent);
      }
      await aMinuteLater();
      await resend().expect(429);
      const last = codeIn(await mailTo(person.email, 5));
      await browser.post('/api/v1/auth/two-factor/verify').send({ code: last }).expect(200);
    });

    it('cannot complete a sign-in from before the password was changed', async () => {
      const person = await verified();
      await choose(person, true);
      const { browser } = await begin(person);
      const code = codeIn(await mailTo(person.email, 2));
      await (
        await signedIn(api, person)
      )
        .post('/api/v1/auth/password')
        .send({ newPassword: 'a carpet made of wool' })
        .expect(204);

      await browser.post('/api/v1/auth/two-factor/verify').send({ code }).expect(401);
    });

    it('is only for those whose address is confirmed', async () => {
      const person = await addPerson(api);

      const response = await choose(person, true);

      expect([response.status, codeOf(response)]).toEqual([409, 'email_not_verified']);
    });

    it('is stored only as a keyed hash', async () => {
      const person = await verified();
      await choose(person, true);
      await begin(person);
      const code = codeIn(await mailTo(person.email, 2));

      const [row] = await runSql<{ code_hash: string }>(
        api.database.url,
        `select code_hash from two_factor_challenges where user_id = '${person.id}'`,
      );
      const jobs = await runSql(
        api.database.url,
        `select data - 'at' as data from pgboss.job where data->>'kind' = 'two_factor_code'`,
      );

      expect(row?.code_hash).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(jobs)).not.toContain(`"${code}"`);
    });
  });

  describe('when the store requires it of its staff', () => {
    beforeEach(async () => {
      expect((await setMode('required')).status).toBe(200);
    });

    it('is asked of staff who never chose it, and of no customer', async () => {
      const manager = await verified('manager');

      expect((await begin(manager)).next).toBe('enter_code');
      expect((await begin(await verified('customer'))).next).toBe('done');
      const refused = await choose(manager, false);
      expect([refused.status, codeOf(refused)]).toEqual([409, 'two_factor_required']);
    });

    it('shows in the public configuration', async () => {
      const response = await api.http.get('/api/v1/config').expect(200);

      expect(response.body).toMatchObject({ twoFactor: 'required' });
    });

    it('cannot be switched on by someone whose own address is not confirmed', async () => {
      const other = await addPerson(api, 'admin');

      const response = await (
        await signedIn(api, other)
      )
        .patch('/api/v1/settings/security')
        .send({ twoFactor: 'required' })
        .expect(409);

      expect(codeOf(response)).toBe('email_not_verified');
    });
  });

  it('is asked of nobody when the store has it off', async () => {
    await setMode('optional');
    const person = await verified();
    await choose(person, true);
    await setMode('off');

    expect((await begin(person)).next).toBe('done');
    expect(codeOf(await choose(person, false))).toBe('two_factor_unavailable');
    expect((await mailsTo(person.email)).map((mail) => mail.Subject)).not.toContain(
      'Votre code de connexion',
    );
  });
});

describe('a store that loses its mail server while codes are on', () => {
  it('starts with a warning and lets people sign in without', async () => {
    const database = await createTestDatabase();
    await runSql(
      database.url,
      `insert into settings (key, value) values ('security.two_factor', '"required"')`,
    );
    const warn = vi.spyOn(PinoLogger.prototype, 'warn');
    const api = await startTestApp({ database });
    try {
      expect(warn).toHaveBeenCalledWith(
        { chosen: 'required' },
        expect.stringContaining('SIGN-IN CODES ARE OFF'),
      );
      const person = await addPerson(api, 'admin');
      const response = await api.http
        .post('/api/v1/auth/login')
        .send({ email: person.email, password: PASSWORD })
        .expect(200);
      expect(signInResultSchema.parse(response.body).next).toBe('done');
      expect((await api.http.get('/api/v1/config')).body).toMatchObject({ twoFactor: 'off' });
    } finally {
      warn.mockRestore();
      await api.close();
    }
  });
});

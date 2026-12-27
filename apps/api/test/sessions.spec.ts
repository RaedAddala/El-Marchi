import { problemSchema, sessionSchema, type Session } from '@el-marchi/contracts';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashToken } from '../src/modules/identity/session-tokens.js';
import { startTestApp, type TestApp } from './support/app.js';
import {
  addPerson,
  holding,
  newAddress,
  PASSWORD,
  sessionCookieOf,
  sessionOf,
  signedIn,
} from './support/people.js';
import { runSql } from './support/postgres.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

interface StoredSession extends Record<string, unknown> {
  id: string;
  token_hash: string;
  received_at: Date | null;
  last_seen_at: Date;
  idle_expires_at: Date;
  absolute_expires_at: Date;
}

describe('sessions', () => {
  let api: TestApp;

  beforeAll(async () => {
    api = await startTestApp({ env: { TRUST_PROXY: '1' } });
  });

  afterAll(async () => {
    await api.close();
  });

  const storedOf = (userId: string): Promise<StoredSession[]> =>
    runSql<StoredSession>(
      api.database.url,
      `select * from sessions where user_id = '${userId}' order by created_at`,
    );

  const onlySessionOf = async (userId: string): Promise<StoredSession> => {
    const [session, ...others] = await storedOf(userId);
    if (!session || others.length > 0) throw new Error('Expected one session.');
    return session;
  };

  const letPass = async (userId: string, minutes: number): Promise<void> => {
    const columns = [
      'rotated_at',
      'received_at',
      'reauth_at',
      'last_seen_at',
      'idle_expires_at',
      'absolute_expires_at',
      'created_at',
    ];
    const moved = columns.map((name) => `${name} = ${name} - interval '${minutes} minutes'`);
    await runSql(
      api.database.url,
      `update sessions set ${moved.join(', ')} where user_id = '${userId}'`,
    );
  };

  const me = (token: string) => holding(api, token).get('/api/v1/me');

  const eventsOf = async (userId: string): Promise<string[]> => {
    const rows = await runSql<{ type: string }>(
      api.database.url,
      `select type from auth_events where user_id = '${userId}' order by id`,
    );
    return rows.map((row) => row.type);
  };

  describe('the cookie', () => {
    it('cannot be read by a script and is not sent along by other sites', async () => {
      const person = await addPerson(api);

      const response = await api
        .browser()
        .post('/api/v1/auth/login')
        .set('X-Forwarded-For', person.address)
        .send({ email: person.email, password: PASSWORD })
        .expect(200);

      const cookie = sessionCookieOf(response);
      expect(cookie?.name).toBe('session');
      expect(cookie?.value).toMatch(/^[\w-]{43}$/);
      expect(cookie?.attributes).toEqual(
        expect.arrayContaining(['Path=/', 'HttpOnly', 'SameSite=Lax']),
      );
      expect(cookie?.attributes.join()).not.toMatch(/domain/i);
      expect(JSON.stringify(response.body)).not.toContain(cookie?.value);
    });

    it('is bound to the host and to encryption when the store is served over https', async () => {
      const secure = await startTestApp({
        env: { PUBLIC_ORIGIN: 'https://souk.example', TRUST_PROXY: '1' },
      });
      try {
        const person = await addPerson(secure);
        const response = await secure
          .browser()
          .post('/api/v1/auth/login')
          .send({ email: person.email, password: PASSWORD })
          .expect(200);

        const cookie = sessionCookieOf(response);
        expect(cookie?.name).toBe('__Host-session');
        expect(cookie?.attributes).toEqual(
          expect.arrayContaining(['Path=/', 'HttpOnly', 'Secure', 'SameSite=Lax']),
        );
        const token = cookie?.value ?? '';
        const asked = (header: string) => secure.browser().get('/api/v1/me').set('Cookie', header);
        await asked(`__Host-session=${token}`).expect(200);
        // The other name could have been planted by another subdomain.
        await asked(`session=${token}`).expect(401);
      } finally {
        await secure.close();
      }
    });

    it('is not what the database holds', async () => {
      const person = await addPerson(api);
      const token = await sessionOf(api, person);

      const stored = await onlySessionOf(person.id);
      expect(JSON.stringify(stored)).not.toContain(token);
      expect(stored.token_hash).toBe(hashToken(token));
      await me(stored.token_hash).expect(401);
    });
  });

  describe('that run out', () => {
    it.each([
      ['a customer', 'customer', 30 * DAY, 90 * DAY],
      ['a seller', 'seller', 30 * DAY, 90 * DAY],
      ['a manager', 'manager', 12 * HOUR, 7 * DAY],
      ['an administrator', 'admin', 12 * HOUR, 7 * DAY],
    ] as const)('give %s the limits of the role', async (_who, role, idle, absolute) => {
      const person = await addPerson(api, role);
      await sessionOf(api, person);

      const stored = await onlySessionOf(person.id);
      const from = stored.last_seen_at.getTime();
      expect(stored.idle_expires_at.getTime() - from).toBe(idle);
      expect(stored.absolute_expires_at.getTime() - from).toBe(absolute);
    });

    it('end when they are not used for as long as the idle limit', async () => {
      const person = await addPerson(api);
      const token = await sessionOf(api, person);

      await letPass(person.id, 30 * 24 * 60 - 5);
      await me(token).expect(200);
      await letPass(person.id, 30 * 24 * 60 + 5);
      const response = await me(token).expect(401);

      expect(problemSchema.parse(response.body).code).toBe('unauthenticated');
      expect(sessionCookieOf(response)?.value).toBe('');
      expect(await storedOf(person.id)).toEqual([]);
    });

    it('end at the absolute limit however much they are used', async () => {
      const person = await addPerson(api);
      const token = await sessionOf(api, person);
      await runSql(
        api.database.url,
        `update sessions set absolute_expires_at = now() + interval '2 days' where user_id = '${person.id}'`,
      );
      await letPass(person.id, 2);

      await me(token).expect(200);
      const used = await onlySessionOf(person.id);
      expect(used.idle_expires_at).toEqual(used.absolute_expires_at);

      await letPass(person.id, 2 * 24 * 60);
      await me(token).expect(401);
      expect(await storedOf(person.id)).toEqual([]);
    });

    it('write down their use at most once a minute', async () => {
      const person = await addPerson(api);
      const token = await sessionOf(api, person);
      const before = await onlySessionOf(person.id);

      await me(token).expect(200);
      expect(await onlySessionOf(person.id)).toEqual(before);

      await letPass(person.id, 2);
      await me(token).expect(200);
      const after = await onlySessionOf(person.id);
      expect(Date.now() - after.last_seen_at.getTime()).toBeLessThan(MINUTE);
      expect(after.idle_expires_at.getTime() - after.last_seen_at.getTime()).toBe(30 * DAY);
    });
  });

  it('end when the account is disabled, also one that was started a moment before', async () => {
    const person = await addPerson(api);
    const token = await sessionOf(api, person);
    await runSql(
      api.database.url,
      `update users set status = 'disabled' where id = '${person.id}'`,
    );

    await me(token).expect(401);

    expect(await storedOf(person.id)).toEqual([]);
  });

  describe('whose token is replaced', () => {
    const renewed = async (requests: number) => {
      const person = await addPerson(api);
      const token = await sessionOf(api, person);
      await letPass(person.id, 61);
      const answers = await Promise.all(
        Array.from({ length: requests }, () => me(token).then((response) => response)),
      );
      return { person, token, answers };
    };

    const tokenIn = (answers: Awaited<ReturnType<typeof renewed>>['answers']): string =>
      answers.map((answer) => sessionCookieOf(answer)?.value).find(Boolean) ?? '';

    it('keep it for an hour of use', async () => {
      const person = await addPerson(api);
      const token = await sessionOf(api, person);
      await letPass(person.id, 58);

      const response = await me(token).expect(200);

      expect(sessionCookieOf(response)).toBeUndefined();
    });

    it('let every one of the requests sent at the same time through, with one new token', async () => {
      const { person, token, answers } = await renewed(12);

      expect(answers.map((answer) => answer.status)).toEqual(Array.from(answers, () => 200));
      const given = new Set(answers.map((answer) => sessionCookieOf(answer)?.value));
      expect(given.size).toBe(1);
      const next = tokenIn(answers);
      expect(next).not.toBe(token);
      expect((await onlySessionOf(person.id)).token_hash).toBe(hashToken(next));
      await me(next).expect(200);
    });

    it('agree on the new token when several requests set out to replace it at once', async () => {
      const person = await addPerson(api);
      const token = await sessionOf(api, person);
      await letPass(person.id, 61);
      const other = new pg.Client({ connectionString: api.database.url });
      await other.connect();
      try {
        // Nobody can write to the session until all of them want to.
        await other.query('begin');
        await other.query('select 1 from sessions where user_id = $1 for update', [person.id]);
        const asked = Promise.all(
          Array.from({ length: 4 }, () => me(token).then((response) => response)),
        );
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
          .toBe(4);
        await other.query('rollback');

        const answers = await asked;
        expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200, 200]);
        expect(new Set(answers.map((answer) => sessionCookieOf(answer)?.value)).size).toBe(1);
        await me(tokenIn(answers)).expect(200);
      } finally {
        await other.end();
      }
    });

    it('take the old token until the new one arrives, however long an answer was lost', async () => {
      const { person, token, answers } = await renewed(1);
      await letPass(person.id, 5);

      const again = await me(token).expect(200);

      expect(sessionCookieOf(again)?.value).toBe(tokenIn(answers));
    });

    it('take the old token for half a minute after the new one arrived', async () => {
      const { person, token, answers } = await renewed(1);
      await me(tokenIn(answers)).expect(200);

      const late = await me(token).expect(200);

      expect(sessionCookieOf(late)).toBeUndefined();
      expect(await eventsOf(person.id)).toEqual([]);
    });

    it('end for everyone when the old token turns up after that', async () => {
      const { person, token, answers } = await renewed(1);
      const next = tokenIn(answers);
      await me(next).expect(200);
      await letPass(person.id, 1);

      const replayed = await Promise.all([me(token), me(token), me(token)]);

      expect(replayed.map((answer) => answer.status)).toEqual([401, 401, 401]);
      expect(await storedOf(person.id)).toEqual([]);
      expect(await eventsOf(person.id)).toEqual(['session_replayed']);
      await me(next).expect(401);
    });

    it('send the new token even with an answer that refuses', async () => {
      const person = await addPerson(api);
      const token = await sessionOf(api, person);
      await letPass(person.id, 61);

      const refused = await holding(api, token).get('/api/v1/users').expect(403);

      await me(sessionCookieOf(refused)?.value ?? '').expect(200);
    });
  });

  describe('as their owner sees them', () => {
    it('are listed with where they are from, last used first', async () => {
      const person = await addPerson(api);
      await sessionOf(api, person);
      await letPass(person.id, 10);
      const browser = await signedIn(api, person);

      const response = await browser.get('/api/v1/me/sessions').expect(200);

      const page = response.body as { items: Session[]; total: number };
      expect(page.total).toBe(2);
      expect(page.items.map((session) => sessionSchema.parse(session).current)).toEqual([
        true,
        false,
      ]);
      expect(page.items[0]).toMatchObject({ address: person.address, userAgent: 'Test browser' });
    });

    it('are not listed once they have run out', async () => {
      const person = await addPerson(api);
      await sessionOf(api, person);
      await letPass(person.id, 31 * 24 * 60);
      const browser = await signedIn(api, person);

      const response = await browser.get('/api/v1/me/sessions').expect(200);

      expect(response.body).toMatchObject({ total: 1, items: [{ current: true }] });
    });

    it('can be ended one by one', async () => {
      const person = await addPerson(api);
      const phone = await sessionOf(api, person);
      const lost = await onlySessionOf(person.id);
      const browser = await signedIn(api, person);

      await browser.delete(`/api/v1/me/sessions/${lost.id}`).expect(204);

      await me(phone).expect(401);
      await browser.get('/api/v1/me').expect(200);
      expect(await eventsOf(person.id)).toEqual(['session_revoked']);
    });

    it.each(['customer', 'admin'] as const)(
      'cannot be ended by somebody else, even %s',
      async (role) => {
        const owner = await addPerson(api);
        const token = await sessionOf(api, owner);
        const { id } = await onlySessionOf(owner.id);
        const browser = await signedIn(api, await addPerson(api, role));

        const others = await browser.delete(`/api/v1/me/sessions/${id}`).expect(404);
        const unknown = await browser.delete(`/api/v1/me/sessions/${randomUUID()}`).expect(404);

        expect(problemSchema.parse(others.body).code).toBe(problemSchema.parse(unknown.body).code);
        await me(token).expect(200);
      },
    );
  });

  it('are not accepted under a name nobody was given', async () => {
    await api.browser().get('/api/v1/me').expect(401);
    await me('').expect(401);
    await me('x'.repeat(4000)).expect(401);
    await me('%E0%A4%A').expect(401);
    await api.browser().get('/api/v1/me').set('X-Forwarded-For', newAddress()).expect(401);
  });
});

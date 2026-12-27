import { failedJobSchema, pageSchema } from '@el-marchi/contracts';
import { connect, createServer, type AddressInfo, type Server, type Socket } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as z from 'zod';
import { Db } from '../src/platform/db/db.js';
import { defineJob } from '../src/platform/jobs/job.js';
import { DEAD_LETTERS, Jobs } from '../src/platform/jobs/jobs.service.js';
import { startTestApp, type TestApp } from './support/app.js';
import { addPerson, signedIn, type Person } from './support/people.js';
import { createTestDatabase, runSql } from './support/postgres.js';

const cleanup = defineJob('identity_cleanup', z.object({}));

interface JobRow {
  readonly name: string;
  readonly state: string;
  readonly retry_count: number;
  readonly said: string | null;
}

const jobsOf = (api: TestApp, name: string): Promise<JobRow[]> =>
  runSql<JobRow & Record<string, unknown>>(
    api.database.url,
    `select name, state::text, retry_count, output::text as said from pgboss.job
     where name = '${name}' order by created_on`,
  );

describe('a job', () => {
  let api: TestApp;

  beforeAll(async () => {
    api = await startTestApp();
  });

  afterAll(async () => {
    await api.close();
  });

  it('exists only when the change it belongs to was committed', async () => {
    const db = api.app.get(Db);
    const jobs = api.app.get(Jobs);

    await expect(
      db.transaction(async () => {
        await jobs.send(cleanup, {});
        throw new Error('rolled back');
      }),
    ).rejects.toThrow('rolled back');
    expect(await jobsOf(api, cleanup.name)).toEqual([]);

    await db.transaction(() => jobs.send(cleanup, {}));
    await expect
      .poll(async () => (await jobsOf(api, cleanup.name)).map((job) => job.state))
      .toEqual(['completed']);
  });

  it('cleans up once a day what has run out', async () => {
    const person = await addPerson(api);
    const id = `'${person.id}'`;
    await runSql(
      api.database.url,
      `insert into email_tokens (user_id, purpose, email, token_hash, expires_at)
       values (${id}, 'verify_email', 'x', 'old', now() - interval '1 minute'),
              (${id}, 'verify_email', 'x', 'good', now() + interval '1 minute')`,
      `insert into two_factor_challenges (user_id, token_hash, last_sent_at, expires_at)
       values (${id}, 'old', now(), now() - interval '1 minute')`,
      `insert into sessions (user_id, token_hash, rotated_at, reauth_at, last_seen_at, idle_expires_at, absolute_expires_at, created_at)
       values (${id}, 'idle', now(), now(), now(), now() - interval '1 minute', now() + interval '1 day', now()),
              (${id}, 'good', now(), now(), now(), now() + interval '1 minute', now() + interval '1 day', now())`,
      `insert into auth_events (type, user_id, created_at)
       values ('signed_in', ${id}, now() - interval '366 days'),
              ('signed_in', ${id}, now() - interval '364 days'),
              ('sign_in_failed', null, now() - interval '31 days'),
              ('sign_in_failed', null, now() - interval '29 days')`,
    );
    const [schedule] = await runSql<{ cron: string; timezone: string }>(
      api.database.url,
      `select cron, timezone from pgboss.schedule where name = '${cleanup.name}'`,
    );
    expect(schedule).toEqual({ cron: '17 3 * * *', timezone: 'UTC' });

    await api.app.get(Jobs).send(cleanup, {});

    const left = async () =>
      (
        await runSql<{ what: string }>(
          api.database.url,
          `select 'token ' || token_hash as what from email_tokens
           union all select 'challenge' from two_factor_challenges
           union all select 'session ' || token_hash from sessions
           union all select type || ' ' || (now()::date - created_at::date) from auth_events
           order by what`,
        )
      ).map((row) => row.what);
    await expect
      .poll(left)
      .toEqual(['session good', 'sign_in_failed 29', 'signed_in 364', 'token good']);
  });
});

describe('a mail the server does not take', () => {
  let api: TestApp;
  let server: Server;
  let isAccepting = false;
  const taken: string[] = [];

  const converse = (socket: Socket): void => {
    let isData = false;
    let text = '';
    socket.on('error', () => undefined);
    socket.write('220 test\r\n');
    socket.on('data', (chunk) => {
      text += chunk.toString();
      if (isData) {
        if (!text.includes('\r\n.\r\n')) return;
        taken.push(text);
        [isData, text] = [false, ''];
        socket.write('250 taken\r\n');
        return;
      }
      if (!text.endsWith('\r\n')) return;
      const command = text.slice(0, 4).toUpperCase();
      text = '';
      if (command === 'RCPT' && !isAccepting) socket.write('451 not now, person@example.test\r\n');
      else if (command === 'DATA') {
        isData = true;
        socket.write('354 go on\r\n');
      } else socket.write('250 fine\r\n');
    });
  };

  beforeAll(async () => {
    server = createServer(converse);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const { port } = server.address() as AddressInfo;
    api = await startTestApp({
      env: { SMTP_URL: `smtp://127.0.0.1:${port}`, MAIL_FROM: 'shop@example.test' },
    });
  });

  afterAll(async () => {
    await api.close();
    server.close();
  });

  const mailOf = async (person: Person): Promise<JobRow | undefined> => {
    const [job] = await runSql<JobRow & Record<string, unknown>>(
      api.database.url,
      `select name, state::text, retry_count, output::text as said from pgboss.job
       where name = 'identity_mail' and data->>'email' = '${person.email}'`,
    );
    return job;
  };

  const ask = (email: string) =>
    api.http.post('/api/v1/auth/forgot-password').send({ email }).expect(204);

  const tryAgain = async () => {
    await runSql(
      api.database.url,
      `update pgboss.job set start_after = now() where state = 'retry'`,
    );
    await ask('nobody@example.test');
  };

  it('is sent again later, with a link that works', async () => {
    const person = await addPerson(api);
    await ask(person.email);
    await expect.poll(async () => (await mailOf(person))?.state).toBe('retry');
    expect((await mailOf(person))?.said).toContain('(451)');
    expect((await mailOf(person))?.said).not.toContain('@');
    const links = await runSql(api.database.url, 'select id from email_tokens');
    expect(links).toEqual([]);

    isAccepting = true;
    await tryAgain();

    await expect
      .poll(async () => (await mailOf(person))?.state, { timeout: 25_000 })
      .toBe('completed');
    expect(taken).toHaveLength(1);
    expect(await runSql(api.database.url, 'select id from email_tokens')).toHaveLength(1);
    isAccepting = false;
  });

  it('is put aside when it failed every time', async () => {
    const person = await addPerson(api);
    await ask(person.email);
    await expect.poll(async () => (await mailOf(person))?.state).toBe('retry');
    await runSql(
      api.database.url,
      `update pgboss.job set retry_count = retry_limit - 1 where state = 'retry'`,
    );
    await tryAgain();

    await expect
      .poll(async () => (await jobsOf(api, DEAD_LETTERS)).length, { timeout: 25_000 })
      .toBe(1);
    expect((await mailOf(person))?.state).toBe('failed');

    const admin = await signedIn(api, await addPerson(api, 'admin'));
    const failed = async () => {
      const response = await admin.get('/api/v1/jobs/failed').expect(200);
      return pageSchema(failedJobSchema).parse(response.body);
    };
    const { items, total } = await failed();
    expect(total).toBe(1);
    expect(items[0]).toMatchObject({ job: 'identity_mail', tries: 8 });
    expect(items[0]?.reason).toContain('(451)');
    expect(JSON.stringify(items)).not.toContain('@');

    isAccepting = true;
    const retried = await admin.post('/api/v1/jobs/failed/retry').send({}).expect(200);
    expect(retried.body).toEqual({ retried: 1 });
    await expect.poll(() => taken.some((mail) => mail.includes(person.email))).toBe(true);
    expect((await failed()).total).toBe(0);
    await admin.delete(`/api/v1/jobs/failed/${String(items[0]?.id)}`).expect(404);
    isAccepting = false;
  });
});

describe('an application that starts before its database', () => {
  it('does its jobs once the database is there', async () => {
    const database = await createTestDatabase();
    const target = new URL(database.url);
    const relay = createServer((client) => {
      const server = connect(Number(target.port), target.hostname);
      client.on('error', () => server.destroy());
      server.on('error', () => client.destroy());
      client.pipe(server).pipe(client);
    });
    const listen = (port: number) =>
      new Promise<void>((resolve) => {
        relay.listen(port, '127.0.0.1', resolve);
      });
    await listen(0);
    const { port } = relay.address() as AddressInfo;
    await new Promise((resolve) => {
      relay.close(resolve);
    });
    const url = new URL(database.url);
    url.hostname = '127.0.0.1';
    url.port = String(port);
    const api = await startTestApp({ database, env: { DATABASE_URL: url.toString() } });
    try {
      await api.http.get('/api/v1/health/ready').expect(503);

      await listen(port);

      const jobs = api.app.get(Jobs);
      await expect
        .poll(
          () =>
            jobs.send(cleanup, {}).then(
              () => 'sent',
              () => 'not yet',
            ),
          {
            timeout: 20_000,
            interval: 200,
          },
        )
        .toBe('sent');
      await expect
        .poll(async () => (await jobsOf(api, cleanup.name)).map((job) => job.state))
        .toEqual(['completed']);
    } finally {
      await api.close();
      relay.close();
    }
  });
});

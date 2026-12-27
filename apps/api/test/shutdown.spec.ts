import { sql } from 'drizzle-orm';
import { rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { Db } from '../src/platform/db/db.js';
import { startTestApp } from './support/app.js';
import { runSql } from './support/postgres.js';
import { SamplesController, SLOW_SAMPLE_LOCK } from './support/samples.js';

describe('stopping the application', () => {
  it('finishes the request in flight, then lets go of the database', async () => {
    const api = await startTestApp({ controllers: [SamplesController] });
    const db = api.app.get(Db);
    await api.app.listen(0, '127.0.0.1');
    const { port } = api.app.getHttpServer().address() as AddressInfo;
    const origin = `http://127.0.0.1:${port}`;

    // The request cannot end before the test lets it: its query waits for this lock.
    const holder = new pg.Client({ connectionString: api.database.url });
    await holder.connect();
    await holder.query('select pg_advisory_lock($1)', [SLOW_SAMPLE_LOCK]);

    const inFlight = fetch(`${origin}/api/v1/samples/slow`);
    // Ask the application to stop only once the request is being served: its query is waiting.
    await expect
      .poll(
        async () => {
          const waiting = await holder.query(
            `select 1 from pg_stat_activity
             where datname = current_database() and application_name = 'el-marchi-api'
               and wait_event_type = 'Lock' and wait_event = 'advisory'`,
          );
          return waiting.rowCount;
        },
        { timeout: 30_000, interval: 20 },
      )
      .toBe(1);
    const stopped = api.app.close();
    // Only once the server has stopped accepting: an earlier answer would say nothing about
    // what stopping waits for.
    await expect
      .poll(() => api.app.getHttpServer().listening, { timeout: 30_000, interval: 20 })
      .toBe(false);
    await holder.query('select pg_advisory_unlock($1)', [SLOW_SAMPLE_LOCK]);
    await holder.end();

    const response = await inFlight;
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });

    await stopped;
    await expect(fetch(`${origin}/api/v1/health/ready`)).rejects.toThrow();
    await expect(db.tx.execute(sql`select 1`)).rejects.toThrow();
    const connections = await runSql<{ open: number }>(
      api.database.url,
      `select count(*)::int as open from pg_stat_activity
       where datname = current_database() and application_name = 'el-marchi-api'`,
    );
    expect(connections).toEqual([{ open: 0 }]);

    // `api.close()` would stop the application a second time.
    await api.database.drop();
    await rm(api.storageRoot, { recursive: true, force: true });
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp, type TestApp } from './support/app.js';
import { runSql } from './support/postgres.js';
import { SamplesController } from './support/samples.js';

describe('transactions', () => {
  let api: TestApp;

  const storedKeys = async (prefix: string) => {
    const rows = await runSql<{ key: string }>(
      api.database.url,
      `select key from settings where key like '${prefix}%' order by key`,
    );
    return rows.map((row) => row.key);
  };
  const pair = (first: string, second: string, fail = false) =>
    api.http.post('/api/v1/samples/pairs').send({ first, second, fail });

  beforeAll(async () => {
    api = await startTestApp({ controllers: [SamplesController] });
  });

  afterAll(async () => {
    await api.close();
  });

  it('roll back what was written when the handler throws or the database refuses midway', async () => {
    await pair('kept-1', 'kept-2').expect(201);

    const thrown = await pair('lost-1', 'lost-2', true).expect(422);
    await pair('half-1', 'kept-1').expect(409);

    expect(thrown.body).toMatchObject({ code: 'pair_refused' });
    expect(await storedKeys('lost-')).toEqual([]);
    expect(await storedKeys('half-')).toEqual([]);
  });

  it('keep concurrent requests apart', async () => {
    const [failed, succeeded] = await Promise.all([pair('a-1', 'a-2', true), pair('b-1', 'b-2')]);

    expect([failed.status, succeeded.status]).toEqual([422, 201]);
    expect(await storedKeys('a-')).toEqual([]);
    expect(await storedKeys('b-')).toEqual(['b-1', 'b-2']);
  });
});

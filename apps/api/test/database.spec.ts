import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp, type TestApp } from './support/app.js';
import { byCodeUnit } from './support/order.js';
import { runSql } from './support/postgres.js';
import { SamplesController } from './support/samples.js';

describe('the database', () => {
  let api: TestApp;

  const storedKeys = async (prefix: string) => {
    const rows = await runSql<{ key: string }>(
      api.database.url,
      `select key from settings where key like '${prefix}%' order by key`,
    );
    return rows.map((row) => row.key);
  };

  beforeAll(async () => {
    api = await startTestApp({ controllers: [SamplesController] });
  });

  afterAll(async () => {
    await api.close();
  });

  describe('transactions', () => {
    it('commits everything a transaction wrote when it ends well', async () => {
      await api.http
        .post('/api/v1/samples/pairs')
        .send({ first: 'kept-1', second: 'kept-2', fail: false })
        .expect(201);

      expect(await storedKeys('kept-')).toEqual(['kept-1', 'kept-2']);
    });

    it('rolls back what a transaction wrote when it throws', async () => {
      const response = await api.http
        .post('/api/v1/samples/pairs')
        .send({ first: 'lost-1', second: 'lost-2', fail: true })
        .expect(422);

      expect(response.body).toMatchObject({ code: 'pair_refused' });
      expect(await storedKeys('lost-')).toEqual([]);
    });

    it('rolls back when the database refuses a statement midway', async () => {
      await api.http
        .post('/api/v1/samples/pairs')
        .send({ first: 'half-1', second: 'kept-1', fail: false })
        .expect(409);

      expect(await storedKeys('half-')).toEqual([]);
    });

    it('keeps concurrent requests in their own transactions', async () => {
      const [failed, succeeded] = await Promise.all([
        api.http.post('/api/v1/samples/pairs').send({ first: 'a-1', second: 'a-2', fail: true }),
        api.http.post('/api/v1/samples/pairs').send({ first: 'b-1', second: 'b-2', fail: false }),
      ]);

      expect([failed.status, succeeded.status]).toEqual([422, 201]);
      expect(await storedKeys('a-')).toEqual([]);
      expect(await storedKeys('b-')).toEqual(['b-1', 'b-2']);
    });
  });

  describe('what the schema relies on', () => {
    it('generates UUIDv7 ids natively, in creation order', async () => {
      const rows = await runSql<{ id: string }>(
        api.database.url,
        'select uuidv7()::text as id from generate_series(1, 50)',
      );
      const ids = rows.map((row) => row.id);

      expect(ids.every((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-/.test(id))).toBe(true);
      expect(ids.toSorted(byCodeUnit)).toEqual(ids);
    });

    it('sorts text the way people read it, in every clone of the template', async () => {
      const rows = await runSql<{ word: string }>(
        api.database.url,
        `select word from (values ('Zoo'), ('école'), ('apple'), ('zebra'), ('Eclair')) as words(word) order by word`,
      );

      expect(rows.map((row) => row.word)).toEqual(['apple', 'Eclair', 'école', 'zebra', 'Zoo']);
    });
  });
});

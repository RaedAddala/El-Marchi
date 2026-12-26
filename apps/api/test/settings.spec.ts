import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as z from 'zod';
import { Db } from '../src/platform/db/db.js';
import { defineSetting } from '../src/platform/settings/setting.js';
import { SettingsService } from '../src/platform/settings/settings.service.js';
import { startTestApp, type TestApp } from './support/app.js';
import { runSql } from './support/postgres.js';

const mode = defineSetting('test.mode', z.enum(['off', 'optional', 'required']), 'off');
const limits = defineSetting(
  'test.limits',
  z.object({ perOrder: z.int().min(1), note: z.string().optional() }),
  { perOrder: 5 },
);
const USER_ID = '0199c0de-0000-7000-8000-00000000000a';

describe('runtime settings', () => {
  let api: TestApp;
  let settings: SettingsService;

  beforeAll(async () => {
    api = await startTestApp();
    settings = api.app.get(SettingsService);
  });

  afterAll(async () => {
    await api.close();
  });

  it('has its default value until someone changes it', async () => {
    expect(await settings.get(mode)).toBe('off');
    expect(await settings.get(limits)).toEqual({ perOrder: 5 });
  });

  it('keeps a changed value, and records who changed it and when', async () => {
    await settings.set(mode, 'required', USER_ID);

    expect(await settings.get(mode)).toBe('required');
    const [row] = await runSql<{ updated_by: string; age: number }>(
      api.database.url,
      `select updated_by, extract(epoch from now() - updated_at)::float as age from settings where key = 'test.mode'`,
    );
    expect(row?.updated_by).toBe(USER_ID);
    expect(row?.age).toBeLessThan(5);
  });

  it('replaces the value on a second change', async () => {
    await settings.set(limits, { perOrder: 2, note: 'sale' }, USER_ID);
    await settings.set(limits, { perOrder: 3 }, null);

    expect(await settings.get(limits)).toEqual({ perOrder: 3 });
    const rows = await runSql(api.database.url, `select 1 from settings where key = 'test.limits'`);
    expect(rows).toHaveLength(1);
  });

  it('refuses a value the setting does not allow', async () => {
    await expect(settings.set(limits, { perOrder: 0 }, USER_ID)).rejects.toThrow();
    await expect(settings.set(mode, 'sometimes' as 'off', USER_ID)).rejects.toThrow();
  });

  it('falls back to the default when the stored value is no longer allowed', async () => {
    await runSql(
      api.database.url,
      `insert into settings (key, value) values ('test.retired', '"legacy"')`,
    );
    const retired = defineSetting('test.retired', z.enum(['a', 'b']), 'a');

    expect(await settings.get(retired)).toBe('a');
  });

  it('is undone with the transaction that changed it', async () => {
    const db = api.app.get(Db);
    const flag = defineSetting('test.flag', z.boolean(), false);

    await expect(
      db.transaction(async () => {
        await settings.set(flag, true, null);
        expect(await settings.get(flag)).toBe(true);
        throw new Error('the change this belonged to failed');
      }),
    ).rejects.toThrow('the change this belonged to failed');

    expect(await settings.get(flag)).toBe(false);
  });
});

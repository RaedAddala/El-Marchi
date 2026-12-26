import { describe, expect, it } from 'vitest';
import * as z from 'zod';
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE,
  MAX_PAGE_SIZE,
  pageQuerySchema,
  pageSchema,
} from './pagination.js';

describe('pageQuerySchema', () => {
  it('applies the defaults when nothing is given', () => {
    expect(pageQuerySchema.parse({})).toEqual({ page: 1, pageSize: DEFAULT_PAGE_SIZE });
  });

  it('coerces query-string text to numbers', () => {
    expect(pageQuerySchema.parse({ page: '3', pageSize: '50' })).toEqual({ page: 3, pageSize: 50 });
  });

  it('accepts the last page allowed', () => {
    expect(pageQuerySchema.parse({ page: String(MAX_PAGE) }).page).toBe(MAX_PAGE);
  });

  it('accepts the largest page size', () => {
    expect(pageQuerySchema.parse({ pageSize: String(MAX_PAGE_SIZE) }).pageSize).toBe(MAX_PAGE_SIZE);
  });

  it.each([
    ['page zero', { page: '0' }],
    ['a negative page', { page: '-1' }],
    ['a page past the last one allowed', { page: String(MAX_PAGE + 1) }],
    ['a fractional page', { page: '1.5' }],
    ['a page that is not a number', { page: 'abc' }],
    ['an empty page', { page: '' }],
    ['page size zero', { pageSize: '0' }],
    ['a page size over the cap', { pageSize: String(MAX_PAGE_SIZE + 1) }],
  ])('rejects %s', (_name, query) => {
    expect(pageQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('pageSchema', () => {
  const schema = pageSchema(z.object({ id: z.string() }));

  it('accepts a page of valid items', () => {
    const page = { items: [{ id: 'a' }], total: 1, page: 1, pageSize: 20 };
    expect(schema.parse(page)).toEqual(page);
  });

  it('rejects an item that does not match the item schema', () => {
    const page = { items: [{ id: 7 }], total: 1, page: 1, pageSize: 20 };
    expect(schema.safeParse(page).success).toBe(false);
  });

  it('rejects a page size over the cap', () => {
    const page = { items: [], total: 0, page: 1, pageSize: MAX_PAGE_SIZE + 1 };
    expect(schema.safeParse(page).success).toBe(false);
  });

  it('is named after its items, and has no name when they have none', () => {
    const named = pageSchema(z.object({ id: z.string() }).meta({ id: 'SpecThing' }));

    expect(z.globalRegistry.get(named)?.id).toBe('SpecThingPage');
    expect(z.globalRegistry.get(schema)?.id).toBeUndefined();
  });
});

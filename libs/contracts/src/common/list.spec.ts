import { describe, expect, it } from 'vitest';
import { DEFAULT_PAGE_SIZE } from './pagination.js';
import { listQuerySchema, MAX_SEARCH_LENGTH, searchQuerySchema } from './list.js';

describe('listQuerySchema', () => {
  const schema = listQuerySchema(['name', 'createdAt']);

  it('sorts by the first field, ascending, when nothing is given', () => {
    expect(schema.parse({})).toEqual({
      page: 1,
      pageSize: DEFAULT_PAGE_SIZE,
      sort: 'name',
      order: 'asc',
    });
  });

  it('accepts a listed field and an order', () => {
    expect(schema.parse({ sort: 'createdAt', order: 'desc' })).toMatchObject({
      sort: 'createdAt',
      order: 'desc',
    });
  });

  it('uses the default order it was given', () => {
    expect(listQuerySchema(['createdAt'], 'desc').parse({}).order).toBe('desc');
  });

  it.each([
    ['a field that is not listed', { sort: 'passwordHash' }],
    ['an unknown order', { order: 'sideways' }],
    ['a page size above the cap', { pageSize: '101' }],
  ])('rejects %s', (_name, query) => {
    expect(schema.safeParse(query).success).toBe(false);
  });
});

describe('searchQuerySchema', () => {
  it('is optional', () => {
    expect(searchQuerySchema.parse({})).toEqual({});
  });

  it('trims the text', () => {
    expect(searchQuerySchema.parse({ q: '  lamp ' })).toEqual({ q: 'lamp' });
  });

  it.each([
    ['blank text', '   '],
    ['text beyond the limit', 'x'.repeat(MAX_SEARCH_LENGTH + 1)],
  ])('rejects %s', (_name, q) => {
    expect(searchQuerySchema.safeParse({ q }).success).toBe(false);
  });

  it('combines with a list query', () => {
    const schema = listQuerySchema(['name']).extend(searchQuerySchema.shape);
    expect(schema.parse({ q: 'lamp' })).toMatchObject({ q: 'lamp', sort: 'name' });
  });
});

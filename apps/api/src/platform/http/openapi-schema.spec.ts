import { describe, expect, it } from 'vitest';
import * as z from 'zod';
import { SchemaComponents } from './openapi-schema.js';

const money = z
  .object({ amountMinor: z.int().min(0), currency: z.string().length(3) })
  .meta({ id: 'SpecMoney' });

const product = z
  .object({ id: z.uuid(), price: money, oldPrice: money.nullable() })
  .meta({ id: 'SpecProduct' });

describe('SchemaComponents', () => {
  it('refers to a named contract and keeps one copy of it, and of those inside it', () => {
    const components = new SchemaComponents();

    expect(components.describe(product, 'output')).toEqual({
      $ref: '#/components/schemas/SpecProduct',
    });
    expect(components.all()).toEqual({
      SpecMoney: {
        type: 'object',
        properties: {
          amountMinor: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
          currency: { type: 'string', minLength: 3, maxLength: 3 },
        },
        required: ['amountMinor', 'currency'],
      },
      SpecProduct: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          price: { $ref: '#/components/schemas/SpecMoney' },
          oldPrice: { anyOf: [{ $ref: '#/components/schemas/SpecMoney' }, { type: 'null' }] },
        },
        required: ['id', 'price', 'oldPrice'],
      },
    });
  });

  it('describes a contract without a name in place, referring to the named ones inside it', () => {
    const components = new SchemaComponents();

    expect(components.describe(z.object({ total: money }), 'output')).toEqual({
      type: 'object',
      properties: { total: { $ref: '#/components/schemas/SpecMoney' } },
      required: ['total'],
    });
    expect(Object.keys(components.all())).toEqual(['SpecMoney']);
  });

  it('accepts a contract used in both directions when it reads the same in each', () => {
    const components = new SchemaComponents();

    components.describe(money, 'input');
    components.describe(money, 'output');

    expect(Object.keys(components.all())).toEqual(['SpecMoney']);
  });

  it('refuses a contract that reads differently as a request and as a response', () => {
    const withDefault = z.object({ quantity: z.int().default(1) }).meta({ id: 'SpecLine' });
    const components = new SchemaComponents();
    components.describe(withDefault, 'output');

    expect(() => components.describe(withDefault, 'input')).toThrow(/named "SpecLine"/);
  });

  it('refuses two different contracts that share a name', () => {
    const components = new SchemaComponents();
    components.describe(z.object({ a: z.string() }).meta({ id: 'SpecTwin' }), 'output');

    expect(() =>
      components.describe(z.object({ b: z.string() }).meta({ id: 'SpecTwin' }), 'output'),
    ).toThrow(/named "SpecTwin"/);
  });

  it('refuses a type JSON cannot carry', () => {
    expect(() => new SchemaComponents().describe(z.object({ at: z.date() }), 'output')).toThrow();
  });

  it('keeps an expression the contract states, and leaves out the one behind a format', () => {
    const described = new SchemaComponents().describe(
      z.object({ slug: z.string().regex(/^[a-z-]+$/), at: z.iso.datetime(), mail: z.email() }),
      'input',
    );

    expect(described.properties).toEqual({
      slug: { type: 'string', pattern: '^[a-z-]+$' },
      at: { type: 'string', format: 'date-time' },
      mail: { type: 'string', format: 'email' },
    });
  });
});

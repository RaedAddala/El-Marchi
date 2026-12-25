import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOCALES } from './locales.js';

const messagesRoot = join(import.meta.dirname, '../messages');
const codes = LOCALES.map((locale) => locale.code);

/** Flattens `{ a: { b: 'x' } }` to `{ 'a.b': 'x' }`. */
function flatten(value: unknown, prefix = ''): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { [prefix]: value };
  }
  return Object.assign(
    {},
    ...Object.entries(value).map(([key, child]) =>
      flatten(child, prefix === '' ? key : `${prefix}.${key}`),
    ),
  ) as Record<string, unknown>;
}

function readCatalogue(kind: string, code: string): Record<string, unknown> {
  return flatten(JSON.parse(readFileSync(join(messagesRoot, kind, `${code}.json`), 'utf8')));
}

describe.each(['web', 'mail'])('%s catalogues', (kind) => {
  it('has exactly one file per registered locale', () => {
    expect(readdirSync(join(messagesRoot, kind)).sort()).toEqual(
      codes.map((code) => `${code}.json`).sort(),
    );
  });

  it.each(codes)('%s has the same keys as every other locale', (code) => {
    const keys = Object.keys(readCatalogue(kind, code)).sort();
    for (const other of codes) {
      expect(keys, `${kind}/${code}.json compared with ${kind}/${other}.json`).toEqual(
        Object.keys(readCatalogue(kind, other)).sort(),
      );
    }
  });

  it.each(codes)('%s has a non-empty text for every key', (code) => {
    for (const [key, text] of Object.entries(readCatalogue(kind, code))) {
      expect(text, `${kind}/${code}.json: ${key}`).toEqual(expect.any(String));
      expect((text as string).trim(), `${kind}/${code}.json: ${key}`).not.toBe('');
    }
  });
});

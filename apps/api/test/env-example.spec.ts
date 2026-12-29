import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ENV_VARIABLES } from '../src/platform/config/env.schema.js';

const SET_BY_THE_LAUNCHER = ['NODE_ENV'];

const example = readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8');
const listed = [...example.matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map((match) => match[1]);

describe('.env.example', () => {
  it('lists every variable the API reads', () => {
    const expected = ENV_VARIABLES.filter((name) => !SET_BY_THE_LAUNCHER.includes(name));

    expect(listed).toEqual(expect.arrayContaining(expected));
  });
});

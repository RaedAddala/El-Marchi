import { describe, expect, it } from 'vitest';
import { MAX_SLUG_LENGTH, slugSchema } from './slug.js';

describe('slugSchema', () => {
  it.each([
    ['one word', 'lamp'],
    ['words joined by hyphens', 'brass-lamp-2'],
    ['digits alone', '2026'],
    ['the longest slug', 's'.repeat(MAX_SLUG_LENGTH)],
  ])('accepts %s', (_name, slug) => {
    expect(slugSchema.safeParse(slug).success).toBe(true);
  });

  it.each([
    ['an empty slug', ''],
    ['capital letters', 'Brass-Lamp'],
    ['a space', 'brass lamp'],
    ['an underscore', 'brass_lamp'],
    ['a hyphen at the start', '-lamp'],
    ['a hyphen at the end', 'lamp-'],
    ['two hyphens in a row', 'brass--lamp'],
    ['a letter outside ASCII', 'lampe-dorée'],
    ['a slug that is too long', 's'.repeat(MAX_SLUG_LENGTH + 1)],
  ])('rejects %s', (_name, slug) => {
    expect(slugSchema.safeParse(slug).success).toBe(false);
  });
});

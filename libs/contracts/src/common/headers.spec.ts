import { describe, expect, it } from 'vitest';
import { idempotencyKeySchema, MAX_IDEMPOTENCY_KEY_LENGTH } from './headers.js';

describe('idempotencyKeySchema', () => {
  it.each([
    ['a UUID', '0199c0de-0000-7000-8000-000000000001'],
    ['any printable ASCII', 'order#42!~'],
    ['the longest key', 'k'.repeat(MAX_IDEMPOTENCY_KEY_LENGTH)],
  ])('accepts %s', (_name, key) => {
    expect(idempotencyKeySchema.safeParse(key).success).toBe(true);
  });

  it.each([
    ['an empty key', ''],
    ['a key with a space', 'two words'],
    ['a key with a line break', 'one\ntwo'],
    ['a key outside ASCII', 'clé'],
    ['a key that is too long', 'k'.repeat(MAX_IDEMPOTENCY_KEY_LENGTH + 1)],
  ])('rejects %s', (_name, key) => {
    expect(idempotencyKeySchema.safeParse(key).success).toBe(false);
  });
});

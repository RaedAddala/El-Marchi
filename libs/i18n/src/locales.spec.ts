import { describe, expect, it } from 'vitest';
import { findLocale, LOCALES } from './locales.js';

describe('locale registry', () => {
  it('has no duplicate codes', () => {
    const codes = LOCALES.map((locale) => locale.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('uses codes the runtime understands', () => {
    for (const { code } of LOCALES) {
      expect(Intl.getCanonicalLocales(code)).toEqual([code]);
    }
  });

  it('finds a locale by its code', () => {
    expect(findLocale('ar')).toEqual({ code: 'ar', name: 'العربية', dir: 'rtl' });
  });

  it('returns nothing for an unknown code', () => {
    expect(findLocale('xx')).toBeUndefined();
  });
});

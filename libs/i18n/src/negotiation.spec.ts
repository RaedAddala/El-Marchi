import { describe, expect, it } from 'vitest';
import { matchAcceptLanguage, matchLocale, negotiateLocale } from './negotiation.js';

const offered = ['ar', 'fr', 'en'];

describe('matchLocale', () => {
  it.each([
    ['an offered code', 'fr', 'fr'],
    ['a regional tag of an offered language', 'ar-TN', 'ar'],
    ['a tag in another letter case', 'EN-gb', 'en'],
    ['a tag with a script and a region', 'ar-Arab-TN', 'ar'],
  ])('finds %s', (_name, tag, expected) => {
    expect(matchLocale(tag, offered)).toBe(expected);
  });

  it('finds a regional variant on offer for a bare language', () => {
    expect(matchLocale('fr', ['en', 'fr-CA'])).toBe('fr-CA');
  });

  it('prefers the exact variant over the bare language', () => {
    expect(matchLocale('fr-CA', ['fr', 'fr-CA'])).toBe('fr-CA');
  });

  it.each([['de'], [''], ['  '], [undefined]])('finds nothing for %j', (tag) => {
    expect(matchLocale(tag, offered)).toBeUndefined();
  });
});

describe('matchAcceptLanguage', () => {
  it('follows the quality values, not the order', () => {
    expect(matchAcceptLanguage('en;q=0.5, fr;q=0.9', offered)).toBe('fr');
  });

  it('takes the first of equally preferred languages', () => {
    expect(matchAcceptLanguage('fr, ar', offered)).toBe('fr');
  });

  it('skips languages that are not on offer', () => {
    expect(matchAcceptLanguage('de-DE, de;q=0.9, ar-TN;q=0.8, *;q=0.1', offered)).toBe('ar');
  });

  it('never picks a language the visitor refuses', () => {
    expect(matchAcceptLanguage('fr;q=0, en;q=0.2', offered)).toBe('en');
  });

  it.each([['de, es'], ['*'], [';;,,='], ['fr;q=abc'], [''], [undefined]])(
    'finds nothing in %j',
    (header) => {
      expect(matchAcceptLanguage(header, offered)).toBeUndefined();
    },
  );
});

describe('negotiateLocale', () => {
  const signals = { explicit: 'ar', cookie: 'fr', acceptLanguage: 'en' };

  it('lets the explicit language win', () => {
    expect(negotiateLocale(signals, offered, 'en')).toBe('ar');
  });

  it('falls back to the saved choice', () => {
    expect(negotiateLocale({ ...signals, explicit: undefined }, offered, 'en')).toBe('fr');
  });

  it('then to Accept-Language', () => {
    expect(negotiateLocale({ acceptLanguage: 'fr-FR, en;q=0.5' }, offered, 'ar')).toBe('fr');
  });

  it('then to the default', () => {
    expect(negotiateLocale({}, offered, 'ar')).toBe('ar');
  });

  it('skips a signal that names a language which is not on offer', () => {
    expect(
      negotiateLocale({ explicit: 'de', cookie: 'xx', acceptLanguage: 'en' }, offered, 'ar'),
    ).toBe('en');
  });

  it('only ever answers with an offered language or the default', () => {
    expect(negotiateLocale({ explicit: 'en' }, ['ar', 'fr'], 'fr')).toBe('fr');
  });
});

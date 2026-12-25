export type Direction = 'ltr' | 'rtl';

export interface Locale {
  /** BCP 47 language tag; also the file name of the locale's catalogues. */
  readonly code: string;
  /** The language's name in that language, as shown in a language switcher. */
  readonly name: string;
  readonly dir: Direction;
}

/**
 * Every language the code base ships. To add one, add an entry here and a
 * `<code>.json` file in `messages/web` and `messages/mail`. A deployment
 * chooses which of them it offers.
 */
export const LOCALES = [
  { code: 'ar', name: 'العربية', dir: 'rtl' },
  { code: 'fr', name: 'Français', dir: 'ltr' },
  { code: 'en', name: 'English', dir: 'ltr' },
] as const satisfies readonly Locale[];

export type LocaleCode = (typeof LOCALES)[number]['code'];

export function findLocale(code: string): Locale | undefined {
  return LOCALES.find((locale) => locale.code === code);
}

type Direction = 'ltr' | 'rtl';

export interface Locale {
  readonly code: string;
  readonly name: string;
  readonly dir: Direction;
}

/**
 * To add one, add an entry here and a `<code>.json` file in `messages/web` and `messages/mail`.
 */
export const LOCALES = [
  { code: 'ar', name: 'العربية', dir: 'rtl' },
  { code: 'fr', name: 'Français', dir: 'ltr' },
  { code: 'en', name: 'English', dir: 'ltr' },
] as const satisfies readonly Locale[];

export function findLocale(code: string): Locale | undefined {
  return LOCALES.find((locale) => locale.code === code);
}

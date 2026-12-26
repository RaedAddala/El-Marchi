/** Cookie in which the web app remembers the language a visitor chose. */
export const LOCALE_COOKIE = 'locale';

/**
 * Request header in which the web app tells the API which language the page is
 * in, taken from the first segment of the page's path (`/ar/...`).
 */
export const LOCALE_HEADER = 'X-Locale';

/** What a request says about the language it wants, strongest signal first. */
export interface LocaleSignals {
  /** The language named outright: the path prefix of the page. */
  readonly explicit?: string | undefined;
  /** The language saved by an earlier choice. */
  readonly cookie?: string | undefined;
  /** The raw `Accept-Language` header. */
  readonly acceptLanguage?: string | undefined;
}

/**
 * Picks the language to answer in: the explicit one, else the saved one, else
 * the best match for `Accept-Language`, else the default. A signal that names
 * a language which is not on offer is skipped, never an error.
 */
export function negotiateLocale(
  signals: LocaleSignals,
  offered: readonly string[],
  defaultLocale: string,
): string {
  return (
    matchLocale(signals.explicit, offered) ??
    matchLocale(signals.cookie, offered) ??
    matchAcceptLanguage(signals.acceptLanguage, offered) ??
    defaultLocale
  );
}

/**
 * Finds the offered locale for a language tag: the tag itself, then the tag
 * with its subtags removed from the end (`ar-TN` finds `ar`), then an offered
 * regional variant of the same language (`fr` finds `fr-CA`).
 */
export function matchLocale(
  tag: string | undefined,
  offered: readonly string[],
): string | undefined {
  if (!tag) return undefined;
  const wanted = tag.trim().toLowerCase();
  if (!wanted) return undefined;

  const byLowerCase = new Map(offered.map((code) => [code.toLowerCase(), code]));
  for (let candidate = wanted; candidate; candidate = withoutLastSubtag(candidate)) {
    const match = byLowerCase.get(candidate);
    if (match) return match;
  }

  const language = primarySubtag(wanted);
  return offered.find((code) => primarySubtag(code.toLowerCase()) === language);
}

/** Picks the offered locale an `Accept-Language` header prefers most. */
export function matchAcceptLanguage(
  header: string | undefined,
  offered: readonly string[],
): string | undefined {
  if (!header) return undefined;

  const ranges = header
    .split(',')
    .map((part, position) => {
      const [tag = '', ...parameters] = part.split(';');
      return { tag: tag.trim(), quality: qualityOf(parameters), position };
    })
    .filter((range) => range.tag && range.tag !== '*' && range.quality > 0)
    .sort((a, b) => b.quality - a.quality || a.position - b.position);

  for (const range of ranges) {
    const match = matchLocale(range.tag, offered);
    if (match) return match;
  }
  return undefined;
}

function qualityOf(parameters: readonly string[]): number {
  for (const parameter of parameters) {
    const [name, value] = parameter.split('=');
    if (name?.trim().toLowerCase() !== 'q') continue;
    const quality = Number(value);
    return Number.isFinite(quality) ? Math.min(Math.max(quality, 0), 1) : 0;
  }
  return 1;
}

function withoutLastSubtag(tag: string): string {
  const cut = tag.lastIndexOf('-');
  return cut === -1 ? '' : tag.slice(0, cut);
}

function primarySubtag(tag: string): string {
  return tag.split('-', 1)[0] ?? tag;
}

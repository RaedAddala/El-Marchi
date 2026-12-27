export const LOCALE_COOKIE = 'locale';

export const LOCALE_HEADER = 'X-Locale';

interface LocaleSignals {
  readonly explicit?: string | undefined;
  readonly cookie?: string | undefined;
  readonly acceptLanguage?: string | undefined;
}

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

/** `ar-TN` finds `ar`, and `fr` finds `fr-CA`. */
function matchLocale(tag: string | undefined, offered: readonly string[]): string | undefined {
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

function matchAcceptLanguage(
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

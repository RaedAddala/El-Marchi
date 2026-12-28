import {
  type EnvironmentProviders,
  Injectable,
  Service,
  isDevMode,
  type Provider,
} from '@angular/core';
import { LOCALES } from '@el-marchi/i18n';
import {
  provideTransloco,
  provideTranslocoTranspiler,
  type TranslocoLoader,
  type TranslocoTranspiler,
  type TranspileParams,
  type Translation,
} from '@jsverse/transloco';
import { IntlMessageFormat } from 'intl-messageformat';

@Service()
class CatalogueLoader implements TranslocoLoader {
  /** `fr`, or `manage/fr` for the texts that only the back office needs. */
  async getTranslation(path: string): Promise<Translation> {
    const code = path.split('/').at(-1) ?? '';
    const file = (await (path === code
      ? import(`../../../../../../libs/i18n/messages/web/${code}.json`)
      : import(`../../../../../../libs/i18n/messages/manage/${code}.json`))) as {
      default: Translation;
    };
    return file.default;
  }
}

/**
 * Transloco's own ICU plugin uses `new Function`, which a strict content security policy
 * forbids.
 */
@Injectable()
class IcuTranspiler implements TranslocoTranspiler {
  private readonly formats = new Map<string, IntlMessageFormat>();
  private code: string = LOCALES[0].code;

  onLangChanged(code: string): void {
    this.code = code;
    this.formats.clear();
  }

  transpile({ value, params }: TranspileParams): unknown {
    if (typeof value !== 'string' || !value.includes('{')) return value;
    let format = this.formats.get(value);
    if (!format) {
      format = new IntlMessageFormat(value, this.code);
      this.formats.set(value, format);
    }
    return format.format(params as Record<string, string | number>);
  }
}

export function provideTexts(): (Provider | EnvironmentProviders)[] {
  const codes = LOCALES.map(({ code }) => code);
  return [
    provideTransloco({
      config: {
        availableLangs: codes,
        defaultLang: LOCALES[0].code,
        reRenderOnLangChange: true,
        prodMode: !isDevMode(),
      },
      loader: CatalogueLoader,
    }),
    provideTranslocoTranspiler(IcuTranspiler),
  ];
}

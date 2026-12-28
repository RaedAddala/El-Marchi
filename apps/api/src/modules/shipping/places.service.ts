import { ORDER_PROBLEM_CODES, type Places } from '@el-marchi/contracts';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as z from 'zod';
import { InjectConfig, type Config } from '../../platform/config/config.js';
import { Db } from '../../platform/db/db.js';
import { ProblemException } from '../../platform/http/problem.js';
import { selectCities } from './shipping.queries.js';

const namesSchema = z.record(z.string(), z.string());
const containedSchema = z.object({
  supplemental: z.object({
    subdivisionContainment: z.record(z.string(), z.object({ _contains: z.array(z.string()) })),
  }),
});
const englishSchema = z.object({
  subdivisions: z.object({ localeDisplayNames: z.object({ subdivisions: namesSchema }) }),
});

async function read<Schema extends z.ZodType>(
  schema: Schema,
  file: string,
): Promise<z.output<Schema>> {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- files of this program's own packages
  return schema.parse(JSON.parse(await readFile(fileURLToPath(import.meta.resolve(file)), 'utf8')));
}

/** `tn11`, as Unicode writes it, is `TN-11` in ISO 3166-2. */
const isoCode = (id: string): string => `${id.slice(0, 2)}-${id.slice(2)}`.toUpperCase();

/** The regions of the store's country: every country's are known, in English at least. */
@Injectable()
export class PlacesService implements OnModuleInit {
  private readonly regions = new Map<string, ReadonlyMap<string, string>>();

  constructor(
    private readonly db: Db,
    @InjectConfig() private readonly config: Config,
  ) {}

  async onModuleInit(): Promise<void> {
    const [contained, english] = await Promise.all([
      read(containedSchema, 'cldr-core/supplemental/subdivisionContainment.json'),
      read(englishSchema, 'cldr-subdivisions-full/subdivisions/en/en.json'),
    ]);
    const { country, locales } = this.config.store;
    const { subdivisionContainment } = contained.supplemental;
    const ids = subdivisionContainment[country]?._contains ?? [];
    const names = english.subdivisions.localeDisplayNames.subdivisions;
    await Promise.all(
      locales.map(async (locale) => {
        // Not every language has a file: English is what CLDR itself brings.
        const file = `@el-marchi/i18n/messages/regions/${locale}.json`;
        const own = await read(namesSchema, file).catch((): Record<string, string> => ({}));
        const byName = new Intl.Collator(locale);
        const named = ids
          .map((id) => [isoCode(id), own[isoCode(id)] ?? names[id] ?? isoCode(id)] as const)
          .sort(([, one], [, other]) => byName.compare(one, other));
        this.regions.set(locale, new Map(named));
      }),
    );
  }

  async list(locale: string): Promise<Places> {
    const regions = [...this.namesIn(locale)].map(([code, name]) => ({ code, name }));
    return { regions, cities: await selectCities(this.db.tx) };
  }

  /** A country that has regions needs one: without it, no fee is certain. */
  requireRegion(region: string | null): void {
    const known = this.namesIn(this.config.store.defaultLocale);
    if (region === null ? known.size === 0 : known.has(region)) return;
    throw new ProblemException(400, ORDER_PROBLEM_CODES.unknownRegion);
  }

  private namesIn(locale: string): ReadonlyMap<string, string> {
    return this.regions.get(locale) ?? new Map<string, string>();
  }
}

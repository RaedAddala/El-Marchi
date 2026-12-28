import { LOCALES } from '@el-marchi/i18n';
import { IntlMessageFormat } from 'intl-messageformat';
import { readdir, readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const messages = new URL('../../../libs/i18n/messages/', import.meta.url);
const codes = LOCALES.map(({ code }) => code);

type Texts = Map<string, string>;
type Part = ReturnType<IntlMessageFormat['getAst']>[number];

function flatten(value: object, prefix = ''): [string, string][] {
  return Object.entries(value).flatMap(([key, child]: [string, unknown]) =>
    typeof child === 'object' && child !== null
      ? flatten(child, `${prefix}${key}.`)
      : [[prefix + key, String(child)]],
  );
}

async function textsOf(kind: string, code: string): Promise<Texts> {
  const file = await readFile(new URL(`${kind}/${code}.json`, messages), 'utf8');
  return new Map(flatten(JSON.parse(file) as object));
}

const LITERAL = 0;

function parametersOf(parts: readonly Part[]): string[] {
  return parts.flatMap((part) => {
    if (!('value' in part) || (part.type as number) === LITERAL) return [];
    const forms = 'options' in part ? Object.values(part.options) : [];
    return [part.value, ...forms.flatMap((form) => parametersOf(form.value))];
  });
}

const shapeOf = (texts: Texts, code: string) =>
  Object.fromEntries(
    Array.from(texts, ([key, text]) => [
      key,
      new Set(
        parametersOf(new IntlMessageFormat(text, code, undefined, { ignoreTag: true }).getAst()),
      ),
    ]),
  );

describe.each(['web', 'manage', 'mail'])('the %s texts', (kind) => {
  it('have one file for each language', async () => {
    const files = await readdir(new URL(kind, messages));
    expect(new Set(files)).toEqual(new Set(codes.map((code) => `${code}.json`)));
  });

  it.each(codes)('say everything in %s, with the same parameters as in English', async (code) => {
    const texts = await textsOf(kind, code);
    expect(shapeOf(texts, code)).toEqual(shapeOf(await textsOf(kind, 'en'), 'en'));
    expect(Array.from(texts).filter(([, text]) => text.trim() === '')).toEqual([]);
  });
});

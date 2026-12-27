import { MAX_SLUG_LENGTH } from '@el-marchi/contracts';
import { randomBytes } from 'node:crypto';

const ENDING_LENGTH = 7;

const PLAIN: Readonly<Record<string, string>> = {
  œ: 'oe',
  æ: 'ae',
  ß: 'ss',
  ø: 'o',
  đ: 'd',
  ł: 'l',
};

export function slugFrom(name: string): string {
  const plain = name
    .toLowerCase()
    .replace(/[œæßøđł]/g, (letter) => PLAIN[letter] ?? '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '');
  return (plain.match(/[a-z0-9]+/g) ?? [])
    .join('-')
    .slice(0, MAX_SLUG_LENGTH - ENDING_LENGTH)
    .replace(/-$/, '');
}

export function* slugsFor(name: string, otherwise: string): Generator<string> {
  const base = slugFrom(name);
  if (base !== '') yield base;
  for (;;) yield `${base || otherwise}-${randomBytes(3).toString('hex')}`;
}

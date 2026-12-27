import {
  type CategoryNode,
  categoryTreeSchema,
  type ProductSummary,
  pageSchema,
  productSummarySchema,
  storeConfigSchema,
} from '@el-marchi/contracts';
import type * as z from 'zod';
import { API_ADDRESS } from './settings';

const PRODUCTS_IN_A_FILE = 100;

export function robots(origin: string): string {
  return [
    'User-agent: *',
    'Disallow: /*/account',
    'Disallow: /*/sign-in',
    'Disallow: /*/reset-password',
    'Disallow: /*/confirm-email',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
}

export async function siteMap(
  origin: string,
  name: string | undefined,
  visitor = '',
): Promise<string | undefined> {
  const ask = async <Schema extends z.ZodType>(
    path: string,
    schema: Schema,
  ): Promise<z.output<Schema>> => {
    const response = await fetch(new URL(`/api/v1${path}`, API_ADDRESS), {
      headers: { 'X-Forwarded-For': visitor },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`${path} answered ${response.status}`);
    return schema.parse(await response.json());
  };
  const products = (page: number) =>
    ask(`/products?pageSize=${PRODUCTS_IN_A_FILE}&page=${page}`, pageSchema(productSummarySchema));

  if (name === undefined) {
    const { total } = await products(1);
    const files = Math.ceil(total / PRODUCTS_IN_A_FILE);
    const names = ['pages', ...Array.from({ length: files }, (_, index) => String(index + 1))];
    const entries = names.map((file) => {
      const address = escape(`${origin}/sitemap-${file}.xml`);
      return `<sitemap><loc>${address}</loc></sitemap>`;
    });
    return document('sitemapindex', entries);
  }

  const { locales } = await ask('/config', storeConfigSchema);
  if (name === 'pages') {
    const { items } = await ask('/categories', categoryTreeSchema);
    const paths = [
      '',
      '/products',
      ...items.map(({ slug }: CategoryNode) => `/categories/${slug}`),
    ];
    return document(
      'urlset',
      paths.flatMap((path) => entriesFor(origin, path, locales)),
    );
  }
  const page = Number(name);
  if (!Number.isInteger(page) || page < 1 || page > 10_000) return undefined;
  const { items } = await products(page);
  if (items.length === 0) return undefined;
  const paths = items.map(({ slug }: ProductSummary) => `/products/${slug}`);
  return document(
    'urlset',
    paths.flatMap((path) => entriesFor(origin, path, locales)),
  );
}

function entriesFor(origin: string, path: string, locales: readonly string[]): string[] {
  const alternates = locales
    .map((code) => {
      const href = escape(`${origin}/${code}${path}`);
      return `<xhtml:link rel="alternate" hreflang="${escape(code)}" href="${href}"/>`;
    })
    .join('');
  return locales.map((code) => {
    const address = escape(`${origin}/${code}${path}`);
    return `<url><loc>${address}</loc>${alternates}</url>`;
  });
}

function document(kind: 'urlset' | 'sitemapindex', entries: readonly string[]): string {
  const names =
    'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml"';
  return `<?xml version="1.0" encoding="UTF-8"?>\n<${kind} ${names}>${entries.join('')}</${kind}>\n`;
}

function escape(text: string): string {
  const names: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
  return text.replace(/[&<>"]/g, (character) => names[character] ?? character);
}

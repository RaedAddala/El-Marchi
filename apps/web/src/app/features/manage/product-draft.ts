import type { Product, UpdateProduct } from '@el-marchi/contracts';
import * as z from 'zod/mini';
import type { Formats } from '../../core/i18n/formats';
import { amountText } from './amount';

/** A product as it is typed: amounts as text, and a place for each language of the store. */
export interface ProductDraft {
  sellerId: string;
  categoryId: string;
  name: string;
  description: string;
  sourceLocale: string;
  brand: string;
  price: string;
  stock: string;
  slug: string;
  featured: boolean;
  translations: { locale: string; name: string; description: string }[];
}

const MOST_IN_STOCK = 1_000_000;

export const draftSchema = (formats: Formats) =>
  z.object({
    sellerId: z.string(),
    categoryId: z.string().check(z.minLength(1)),
    name: z.string().check(z.trim(), z.minLength(1), z.maxLength(200)),
    description: z.string().check(z.maxLength(10_000)),
    sourceLocale: z.string(),
    brand: z.string().check(z.maxLength(100)),
    price: amountText(formats),
    stock: z
      .string()
      .check(z.refine((text) => /^\d{1,7}$/.test(text.trim()) && Number(text) <= MOST_IN_STOCK)),
    slug: z.string(),
    featured: z.boolean(),
    translations: z.array(
      z
        .object({
          locale: z.string(),
          name: z.string().check(z.maxLength(200)),
          description: z.string().check(z.maxLength(10_000)),
        })
        .check(
          z.refine(({ name, description }) => name.trim() !== '' || description.trim() === '', {
            path: ['name'],
          }),
        ),
    ),
  });

export function draftOf(
  product: Product | undefined,
  locales: readonly string[],
  sourceLocale: string,
  formats: Formats,
): ProductDraft {
  return {
    sellerId: product?.sellerId ?? '',
    categoryId: product?.categoryId ?? '',
    name: product?.name ?? '',
    description: product?.description ?? '',
    sourceLocale: product?.sourceLocale ?? sourceLocale,
    brand: product?.brand ?? '',
    price: product ? formats.fromMinor(product.price.amount) : '',
    stock: String(product?.stock ?? 0),
    slug: product?.slug ?? '',
    featured: product?.featured ?? false,
    translations: locales.map((locale) => {
      const known = product?.translations.find((one) => one.locale === locale);
      return { locale, name: known?.name ?? '', description: known?.description ?? '' };
    }),
  };
}

/** As the API takes them. */
export function fieldsOf(draft: ProductDraft, formats: Formats) {
  const { categoryId, name, description, sourceLocale, featured } = draft;
  return {
    ...{ categoryId, name, description, sourceLocale, featured },
    brand: draft.brand.trim() || null,
    price: formats.toMinor(draft.price) ?? 0,
    stock: Number(draft.stock),
    slug: draft.slug.trim(),
    translations: draft.translations.filter(
      (one) => one.locale !== sourceLocale && one.name.trim() !== '',
    ),
  };
}

/** Only what is different: the rest may have been changed by somebody else. */
export function changesOf(
  before: ReturnType<typeof fieldsOf>,
  after: ReturnType<typeof fieldsOf>,
): UpdateProduct {
  return Object.fromEntries(
    Object.entries(after).filter(
      ([key, value]) =>
        JSON.stringify(value) !== JSON.stringify(before[key as keyof typeof before]),
    ),
  );
}

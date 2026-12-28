import * as z from 'zod/mini';
import type { Formats } from '../../core/i18n/formats';

/** Typed the way the store's currency is written, `12.500`. */
export const amountText = (formats: Formats) =>
  z.string().check(z.refine((text) => formats.toMinor(text) !== undefined));

import * as z from 'zod/mini';
import type { Formats } from '../../core/i18n/formats';

export const amountText = (formats: Formats) =>
  z.string().check(z.refine((text) => formats.toMinor(text) !== undefined));

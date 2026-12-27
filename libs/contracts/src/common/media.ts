export const ACCEPTED_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
] as const;

export type AcceptedImageType = (typeof ACCEPTED_IMAGE_TYPES)[number];

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

/**
 * Most pixels an image may have, width times height. A file of a few
 * kilobytes can describe a picture that needs gigabytes once it is decoded;
 * this is what stops it. Fifty million is above what a phone camera produces.
 */
export const MAX_IMAGE_PIXELS = 50_000_000;

export const MEDIA_PROBLEM_CODES = {
  invalidImage: 'invalid_image',
  imageTooManyPixels: 'image_too_many_pixels',
} as const;

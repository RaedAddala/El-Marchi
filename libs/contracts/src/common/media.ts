export const ACCEPTED_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
] as const;

export type AcceptedImageType = (typeof ACCEPTED_IMAGE_TYPES)[number];

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

/** Against decompression bombs; above what a phone camera makes. */
export const MAX_IMAGE_PIXELS = 50_000_000;

export const MEDIA_PROBLEM_CODES = {
  invalidImage: 'invalid_image',
  imageTooManyPixels: 'image_too_many_pixels',
} as const;

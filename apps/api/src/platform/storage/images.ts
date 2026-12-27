import {
  ACCEPTED_IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_PIXELS,
  MEDIA_PROBLEM_CODES,
  PROBLEM_CODES,
  type AcceptedImageType,
} from '@el-marchi/contracts';
import { fileTypeFromBuffer } from 'file-type';
import sharp, { type Metadata } from 'sharp';
import { ProblemException } from '../http/problem.js';

/** Pixels. An image is never enlarged: a narrower one also keeps a file at its own width. */
const VARIANT_WIDTHS = [160, 480, 1200] as const;

const WEBP = { quality: 80 } as const;
/** Chosen by eye: no difference from the WebP is to be seen. More effort takes five times as long for 7% less. */
const AVIF = { quality: 60, effort: 2 } as const;

/** Each takes a processor and up to 200 MB while it is worked on. */
const AT_ONCE = 2;
const underWay = new Set<Promise<unknown>>();

/** Longest one file may take to encode. A picture within the limits needs a fraction of it. */
const ENCODE_WITHIN_SECONDS = 30;

const DECODED_AS: Readonly<Record<AcceptedImageType, string>> = {
  'image/jpeg': 'jpeg',
  'image/png': 'png',
  'image/webp': 'webp',
  // AVIF is the HEIF container holding AV1.
  'image/avif': 'heif',
};

interface EncodedVariant {
  readonly width: number;
  readonly height: number;
  readonly bytes: Uint8Array;
}

interface PreparedImage {
  readonly width: number;
  readonly height: number;
  readonly variants: readonly EncodedVariant[];
}

function isAccepted(type: string | undefined): type is AcceptedImageType {
  return (ACCEPTED_IMAGE_TYPES as readonly (string | undefined)[]).includes(type);
}

function invalidImage(cause: unknown): ProblemException {
  return new ProblemException(400, MEDIA_PROBLEM_CODES.invalidImage, { cause });
}

/**
 * Nothing of the upload is stored as it came: each file is the decoded picture encoded again,
 * which leaves out the metadata and anything that is not picture.
 */
export async function prepareImage(bytes: Uint8Array): Promise<PreparedImage> {
  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new ProblemException(413, PROBLEM_CODES.payloadTooLarge, {
      params: { maxBytes: MAX_IMAGE_BYTES },
    });
  }
  // From the content alone. A name or a declared type is whatever the sender wrote.
  const type = (await fileTypeFromBuffer(bytes))?.mime;
  if (!isAccepted(type)) {
    throw new ProblemException(415, PROBLEM_CODES.unsupportedMediaType, {
      params: { accepted: ACCEPTED_IMAGE_TYPES.join(', ') },
    });
  }

  const { width, height } = await dimensionsOf(bytes, type);
  if (width * height > MAX_IMAGE_PIXELS) {
    throw new ProblemException(400, MEDIA_PROBLEM_CODES.imageTooManyPixels, {
      params: { maxPixels: MAX_IMAGE_PIXELS },
    });
  }

  const widest = Math.min(width, Math.max(...VARIANT_WIDTHS));
  const widths = [...VARIANT_WIDTHS.filter((candidate) => candidate < widest), widest];
  // eslint-disable-next-line no-await-in-loop -- waits for its turn
  while (underWay.size >= AT_ONCE) await Promise.race(underWay);
  const encoding = encodeAll(bytes, widths);
  const ended = encoding.catch(() => undefined);
  underWay.add(ended);
  try {
    return { width, height, variants: await encoding };
  } catch (error) {
    throw invalidImage(error);
  } finally {
    underWay.delete(ended);
  }
}

/**
 * From the file's header, before a pixel is decoded, so a picture over the limit costs nothing.
 */
async function dimensionsOf(
  bytes: Uint8Array,
  type: AcceptedImageType,
): Promise<{ width: number; height: number }> {
  let metadata: Metadata;
  try {
    metadata = await sharp(bytes, { limitInputPixels: false }).metadata();
  } catch (error) {
    throw invalidImage(error);
  }
  if (metadata.format !== DECODED_AS[type]) {
    throw invalidImage(new Error(`Detected as ${type} but decoded as ${metadata.format}`));
  }
  // As it will be stored: a photograph taken sideways is turned upright.
  return metadata.autoOrient;
}

/** The upload is decoded once, at the widest; the others are made from that. */
async function encodeAll(bytes: Uint8Array, widths: readonly number[]): Promise<EncodedVariant[]> {
  const { data, info } = await sharp(bytes, { limitInputPixels: MAX_IMAGE_PIXELS })
    .autoOrient()
    .resize({ width: Math.max(...widths), withoutEnlargement: true })
    .raw()
    .timeout({ seconds: ENCODE_WITHIN_SECONDS })
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  return Promise.all(
    widths.map(async (wanted) => {
      const file = await sharp(data, { raw: { width, height, channels } })
        .resize({ width: wanted })
        .webp(WEBP)
        .timeout({ seconds: ENCODE_WITHIN_SECONDS })
        .toBuffer({ resolveWithObject: true });
      return { width: file.info.width, height: file.info.height, bytes: file.data };
    }),
  );
}

export function toAvif(stored: Uint8Array): Promise<Uint8Array> {
  return sharp(stored).avif(AVIF).timeout({ seconds: ENCODE_WITHIN_SECONDS }).toBuffer();
}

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

const VARIANT_WIDTHS = [160, 480, 1200] as const;

const WEBP = { quality: 80 } as const;
/** Looks the same as the WebP. More effort takes five times as long for 7% less. */
const AVIF = { quality: 60, effort: 2 } as const;

/** Each takes a processor and up to 200 MB. */
const AT_ONCE = 2;
const underWay = new Set<Promise<unknown>>();

const ENCODE_WITHIN_SECONDS = 30;

const DECODED_AS: Readonly<Record<AcceptedImageType, string>> = {
  'image/jpeg': 'jpeg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'heif',
};

interface EncodedFile {
  readonly width: number;
  readonly bytes: Uint8Array;
}

function isAccepted(type: string | undefined): type is AcceptedImageType {
  return (ACCEPTED_IMAGE_TYPES as readonly (string | undefined)[]).includes(type);
}

function invalidImage(cause: unknown): ProblemException {
  return new ProblemException(400, MEDIA_PROBLEM_CODES.invalidImage, { cause });
}

/** Always encoded again, which drops the metadata and anything that is not picture. */
export async function prepareImage(bytes: Uint8Array): Promise<EncodedFile[]> {
  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new ProblemException(413, PROBLEM_CODES.payloadTooLarge, {
      params: { maxBytes: MAX_IMAGE_BYTES },
    });
  }
  // From the content: the name and the declared type are the sender's claim.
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
    return await encoding;
  } catch (error) {
    throw invalidImage(error);
  } finally {
    underWay.delete(ended);
  }
}

/** From the header, before any pixel is decoded. */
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
  return metadata.autoOrient;
}

async function encodeAll(bytes: Uint8Array, widths: readonly number[]): Promise<EncodedFile[]> {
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
      return { width: file.info.width, bytes: file.data };
    }),
  );
}

export function toAvif(stored: Uint8Array): Promise<Uint8Array> {
  return sharp(stored).avif(AVIF).timeout({ seconds: ENCODE_WITHIN_SECONDS }).toBuffer();
}

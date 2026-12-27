import { MAX_IMAGE_BYTES } from '@el-marchi/contracts';
import sharp from 'sharp';

type Format = 'jpeg' | 'png' | 'webp' | 'avif' | 'gif';

export function picture(width: number, height: number, format: Format = 'jpeg'): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: '#808080',
      noise: { type: 'gaussian', mean: 128, sigma: 30 },
    },
  })
    .toFormat(format)
    .toBuffer();
}

export function photographTakenSideways(width: number, height: number): Promise<Buffer> {
  return (
    sharp({ create: { width, height, channels: 3, background: '#a04020' } })
      .withExif({
        IFD0: { Copyright: PHOTOGRAPHER },
        // The third directory of the metadata is where the camera notes the place.
        IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '36/1 48/1 0/1' },
      })
      // Six is "turn a quarter clockwise to see it upright".
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer()
  );
}

export const PHOTOGRAPHER = 'Photographed by A. Seller';

export async function oversizeJpeg(): Promise<Buffer> {
  const image = await picture(64, 64);
  return Buffer.concat([image, Buffer.alloc(MAX_IMAGE_BYTES + 1 - image.byteLength)]);
}

export function hugeBitmap(): Promise<Buffer> {
  return sharp({ create: { width: 8000, height: 8000, channels: 3, background: '#ffffff' } })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

export async function brokenJpeg(): Promise<Buffer> {
  const image = await picture(400, 300);
  return Buffer.concat([image.subarray(0, 600), Buffer.alloc(2000, 7)]);
}

export const TEXT_FILE = Buffer.from('This is not an image, whatever its name says.\n'.repeat(40));

export const SVG_FILE = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>',
);

export async function inspect(bytes: Uint8Array): Promise<{
  format: string;
  width: number;
  height: number;
  hasMetadata: boolean;
}> {
  const { format, width, height, exif, icc, xmp, iptc, orientation } =
    await sharp(bytes).metadata();
  return {
    format,
    width,
    height,
    hasMetadata: [exif, icc, xmp, iptc, orientation].some((part) => part !== undefined),
  };
}

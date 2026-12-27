import {
  CATALOG_PROBLEM_CODES,
  MAX_PRODUCT_IMAGES,
  PROBLEM_CODES,
  type ProductImage,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import type { CurrentUser } from '../../platform/auth/current-user.js';
import { Db } from '../../platform/db/db.js';
import { ProblemException } from '../../platform/http/problem.js';
import { MediaService, type Media } from '../../platform/storage/media.service.js';
import {
  appendImage,
  deleteImage,
  findManaged,
  orderImages,
  selectFirstImages,
  selectImagesOf,
} from './products.queries.js';

interface ImageReference {
  readonly id: string;
  readonly mediaId: string;
}

const toImage = (id: string, media: Media): ProductImage => ({
  id,
  width: media.width,
  height: media.height,
  variants: [...media.variants],
});

const tooManyImages = (): ProblemException =>
  new ProblemException(409, CATALOG_PROBLEM_CODES.tooManyImages, {
    params: { max: MAX_PRODUCT_IMAGES },
  });

@Injectable()
export class ImagesService {
  constructor(
    private readonly db: Db,
    private readonly media: MediaService,
  ) {}

  async of(productId: string): Promise<ProductImage[]> {
    return [...(await this.resolve(await selectImagesOf(this.db.tx, productId))).values()];
  }

  async firstOf(productIds: readonly string[]): Promise<ReadonlyMap<string, ProductImage>> {
    const rows = await selectFirstImages(this.db.tx, productIds);
    const images = await this.resolve(rows);
    return new Map(
      rows.flatMap(({ id, productId }) => {
        const image = images.get(id);
        return image ? [[productId, image] as const] : [];
      }),
    );
  }

  async resolve(references: readonly ImageReference[]): Promise<ReadonlyMap<string, ProductImage>> {
    const files = await this.media.findMany(references.map(({ mediaId }) => mediaId));
    return new Map(
      references.flatMap(({ id, mediaId }) => {
        const media = files.get(mediaId);
        return media ? [[id, toImage(id, media)] as const] : [];
      }),
    );
  }

  async add(productId: string, bytes: Uint8Array, worker: CurrentUser): Promise<ProductImage> {
    // Asked before the picture is worked on, and again when it is stored.
    await this.requireRoom(productId, worker, { hold: false });
    const media = await this.media.create({ bytes, ownerId: worker.id });
    try {
      return await this.db.transaction(async () => {
        await this.requireRoom(productId, worker, { hold: true });
        return toImage(await appendImage(this.db.tx, productId, media.id), media);
      });
    } catch (error) {
      await this.media.delete(media.id);
      throw error;
    }
  }

  async remove(productId: string, id: string, worker: CurrentUser): Promise<void> {
    await this.db.transaction(async () => {
      const product = await findManaged(this.db.tx, productId, worker, { hold: true });
      const mediaId = product && (await deleteImage(this.db.tx, productId, id));
      if (mediaId === undefined) throw new ProblemException(404, PROBLEM_CODES.notFound);
      await this.media.delete(mediaId);
    });
  }

  async order(productId: string, imageIds: readonly string[], worker: CurrentUser): Promise<void> {
    await this.db.transaction(async () => {
      if (!(await findManaged(this.db.tx, productId, worker, { hold: true }))) {
        throw new ProblemException(404, PROBLEM_CODES.notFound);
      }
      const existing = await selectImagesOf(this.db.tx, productId);
      const wanted = new Set(imageIds);
      const isSame =
        wanted.size === imageIds.length &&
        wanted.size === existing.length &&
        existing.every(({ id }) => wanted.has(id));
      if (!isSame) throw new ProblemException(409, CATALOG_PROBLEM_CODES.imagesDiffer);
      await orderImages(this.db.tx, imageIds);
    });
  }

  private async requireRoom(
    productId: string,
    worker: CurrentUser,
    lock: { readonly hold: boolean },
  ): Promise<void> {
    if (!(await findManaged(this.db.tx, productId, worker, lock))) {
      throw new ProblemException(404, PROBLEM_CODES.notFound);
    }
    const existing = await selectImagesOf(this.db.tx, productId);
    if (existing.length >= MAX_PRODUCT_IMAGES) throw tooManyImages();
  }
}

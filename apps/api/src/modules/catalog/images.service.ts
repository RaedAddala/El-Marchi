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
import { CatalogCache } from './catalog.cache.js';
import { MediaService } from '../../platform/storage/media.service.js';
import type { PictureRow } from './categories.queries.js';
import {
  appendImage,
  checkManaged,
  deleteImage,
  orderImages,
  selectPicturesOf,
} from './products.queries.js';

const tooManyImages = (): ProblemException =>
  new ProblemException(409, CATALOG_PROBLEM_CODES.tooManyImages, {
    params: { max: MAX_PRODUCT_IMAGES },
  });

@Injectable()
export class ImagesService {
  constructor(
    private readonly db: Db,
    private readonly cache: CatalogCache,
    private readonly media: MediaService,
  ) {}

  describe(picture: PictureRow): ProductImage;
  describe(picture: PictureRow | null): ProductImage | null;
  describe(picture: PictureRow | null): ProductImage | null {
    return picture && { id: picture.id, ...this.media.describe(picture) };
  }

  async of(productId: string): Promise<ProductImage[]> {
    const pictures = await selectPicturesOf(this.db.tx, productId);
    return pictures.map((picture) => this.describe(picture));
  }

  async add(productId: string, bytes: Uint8Array, worker: CurrentUser): Promise<ProductImage> {
    // Asked before the picture is worked on, and again when it is stored.
    await this.requireRoom(productId, worker, { hold: false });
    const media = await this.media.create({ bytes, ownerId: worker.id });
    try {
      return await this.cache.change(async () => {
        await this.requireRoom(productId, worker, { hold: true });
        const { id: mediaId, ...picture } = media;
        return { id: await appendImage(this.db.tx, productId, mediaId), ...picture };
      });
    } catch (error) {
      await this.media.delete(media.id);
      throw error;
    }
  }

  async remove(productId: string, id: string, worker: CurrentUser): Promise<void> {
    await this.cache.change(async () => {
      const product = await checkManaged(this.db.tx, productId, worker, { hold: true });
      const mediaId = product && (await deleteImage(this.db.tx, productId, id));
      if (mediaId === undefined) throw new ProblemException(404, PROBLEM_CODES.notFound);
      await this.media.delete(mediaId);
    });
  }

  async order(productId: string, imageIds: readonly string[], worker: CurrentUser): Promise<void> {
    await this.cache.change(async () => {
      if (!(await checkManaged(this.db.tx, productId, worker, { hold: true }))) {
        throw new ProblemException(404, PROBLEM_CODES.notFound);
      }
      const existing = await selectPicturesOf(this.db.tx, productId);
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
    if (!(await checkManaged(this.db.tx, productId, worker, lock))) {
      throw new ProblemException(404, PROBLEM_CODES.notFound);
    }
    const existing = await selectPicturesOf(this.db.tx, productId);
    if (existing.length >= MAX_PRODUCT_IMAGES) throw tooManyImages();
  }
}

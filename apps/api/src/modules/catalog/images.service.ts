import {
  CATALOG_PROBLEM_CODES,
  MAX_PRODUCT_IMAGES,
  type Created,
  type Product,
  type ProductImage,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import type { CurrentUser } from '../../platform/auth/current-user.js';
import { Db } from '../../platform/db/db.js';
import { notFound, type ProblemException, refused } from '../../platform/http/problem.js';
import { CatalogCache } from './catalog.cache.js';
import { MediaService } from '../../platform/storage/media.service.js';
import type { PictureRow } from './categories.queries.js';
import {
  appendImage,
  countPicturesOf,
  deleteImage,
  findManaged,
  orderImages,
  selectPicturesOf,
} from './products.queries.js';
import { areSameIds } from './same-ids.js';

const tooManyImages = (): ProblemException =>
  refused(CATALOG_PROBLEM_CODES.tooManyImages, { max: MAX_PRODUCT_IMAGES });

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
    return picture && this.media.describe(picture);
  }

  async of(productId: string): Promise<Product['images']> {
    const pictures = await selectPicturesOf(
      this.db.tx,
      productId,
      'id',
      'key',
      'widths',
      'hasAvif',
    );
    return pictures.map((picture) => ({ id: picture.id, ...this.describe(picture) }));
  }

  async add(productId: string, bytes: Uint8Array, worker: CurrentUser): Promise<Created> {
    await this.requireRoom(productId, worker, { hold: false });
    const media = await this.media.create(bytes);
    try {
      return await this.cache.change(async () => {
        await this.requireRoom(productId, worker, { hold: true });
        return { id: await appendImage(this.db.tx, productId, media.id) };
      });
    } catch (error) {
      await this.media.delete(media.id);
      throw error;
    }
  }

  async remove(productId: string, id: string, worker: CurrentUser): Promise<void> {
    await this.cache.change(async () => {
      const product = await findManaged(this.db.tx, { id: productId, worker, hold: true }, 'id');
      const mediaId = product && (await deleteImage(this.db.tx, productId, id));
      if (mediaId === undefined) throw notFound();
      await this.media.delete(mediaId);
    });
  }

  async order(productId: string, imageIds: readonly string[], worker: CurrentUser): Promise<void> {
    await this.cache.change(async () => {
      if (!(await findManaged(this.db.tx, { id: productId, worker, hold: true }, 'id'))) {
        throw notFound();
      }
      const existing = await selectPicturesOf(this.db.tx, productId, 'id');
      const ids = existing.map(({ id }) => id);
      if (!areSameIds(imageIds, ids)) throw refused(CATALOG_PROBLEM_CODES.imagesDiffer);
      await orderImages(this.db.tx, imageIds);
    });
  }

  private async requireRoom(
    productId: string,
    worker: CurrentUser,
    { hold }: { readonly hold: boolean },
  ): Promise<void> {
    if (!(await findManaged(this.db.tx, { id: productId, worker, hold }, 'id'))) {
      throw notFound();
    }
    if ((await countPicturesOf(this.db.tx, productId)) >= MAX_PRODUCT_IMAGES) throw tooManyImages();
  }
}

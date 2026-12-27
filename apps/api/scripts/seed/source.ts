// The products of dummyjson.com, a public service of made-up data. Each file is fetched once
// and kept in `var/seed-cache/`.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as z from 'zod';

const ORIGIN = 'https://dummyjson.com';
const CACHE = fileURLToPath(new URL('../../../../var/seed-cache/', import.meta.url));
const TRIES = 4;

const sourceProductSchema = z.object({
  id: z.int(),
  title: z.string(),
  description: z.string(),
  category: z.string(),
  price: z.number(),
  stock: z.int(),
  brand: z.string().optional(),
  images: z.array(z.url()),
});

const sourceSchema = z.object({ products: z.array(sourceProductSchema) });

export type SourceProduct = z.infer<typeof sourceProductSchema>;

export class Source {
  private readonly isOffline: boolean;

  constructor(isOffline: boolean) {
    this.isOffline = isOffline;
  }

  async products(): Promise<SourceProduct[]> {
    const bytes = await this.file('products.json', `${ORIGIN}/products?limit=0`);
    return sourceSchema.parse(JSON.parse(bytes.toString('utf8'))).products;
  }

  async image(url: string): Promise<Buffer> {
    return this.file(join('images', new URL(url).pathname.replace(/[^a-z0-9.]+/gi, '-')), url);
  }

  private async file(name: string, url: string): Promise<Buffer> {
    const path = join(CACHE, name);
    try {
      return await readFile(path);
    } catch {
      if (this.isOffline)
        throw new Error(`${name} is not in ${CACHE}: run once without --offline.`);
    }
    const bytes = await fetchPatiently(url);
    await mkdir(dirname(path), { recursive: true });
    // Written beside it first: a run that is cut off leaves no half file to be taken for a whole one.
    await writeFile(`${path}.part`, bytes);
    await rename(`${path}.part`, path);
    return bytes;
  }
}

async function fetchPatiently(url: string): Promise<Buffer> {
  /* eslint-disable no-await-in-loop -- each try waits for the one before it to fail */
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      if (!response.ok) throw new Error(`it answered ${response.status}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      if (attempt === TRIES) throw new Error(`${url} could not be fetched`, { cause: error });
      await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
    }
  }
  /* eslint-enable no-await-in-loop */
}

// Fills a development store with a catalogue, shops and accounts. Run it with
// `pnpm seed`; it may be run again, and then adds only what is missing.
//
//   --reset       first removes the catalogue and the accounts of an earlier run
//   --count=50    only so many products
//   --no-images   leaves the pictures out
//   --offline     uses only what an earlier run has fetched
import { faker } from '@faker-js/faker';
import type { PaymentStatus, Role, SellerOrderStatus } from '@el-marchi/contracts';
import { NestFactory } from '@nestjs/core';
import { eq, inArray, like } from 'drizzle-orm';
import { parseArgs } from 'node:util';
import { DEPARTMENTS, type Names } from './categories.ts';
import { Source, type SourceProduct } from './source.ts';

const DOMAIN = 'seed.example';
// eslint-disable-next-line sonarjs/no-hardcoded-passwords -- printed at the end, and only ever in a development store
const PASSWORD = 'souk-of-many-lamps';
const SHOPS = 6;
const CUSTOMERS = 5;
const ORDERS = 24;
const AT_ONCE = 6;

const { values: flags } = parseArgs({
  // `pnpm seed -- --reset` passes the separator on as well.
  args: process.argv.slice(2).filter((argument) => argument !== '--'),
  options: {
    reset: { type: 'boolean', default: false },
    count: { type: 'string' },
    'no-images': { type: 'boolean', default: false },
    offline: { type: 'boolean', default: false },
  },
});
const count = flags.count === undefined ? Infinity : Number(flags.count);
if (Number.isNaN(count) || count < 1) {
  stop('--count takes a number of products, such as --count=50.');
}

function stop(why: string): never {
  console.error(why);
  process.exit(1);
}

const built = (path: string): Promise<unknown> =>
  import(new URL(`../../dist/${path}`, import.meta.url).href);

const { AppModule } = (await built('app.module.js')) as typeof import('../../src/app.module.js');
const { CONFIG } = (await built(
  'platform/config/config.js',
)) as typeof import('../../src/platform/config/config.js');
const { Db } = (await built('platform/db/db.js')) as typeof import('../../src/platform/db/db.js');
const { Jobs } = (await built(
  'platform/jobs/jobs.service.js',
)) as typeof import('../../src/platform/jobs/jobs.service.js');
const { MediaService } = (await built(
  'platform/storage/media.service.js',
)) as typeof import('../../src/platform/storage/media.service.js');
const { Passwords } = (await built(
  'modules/identity/auth/passwords.js',
)) as typeof import('../../src/modules/identity/auth/passwords.js');
const { findUserByEmail, insertUser, markEmailVerified } = (await built(
  'modules/identity/users/users.queries.js',
)) as typeof import('../../src/modules/identity/users/users.queries.js');
const { authEvents, users } = (await built(
  'modules/identity/identity.schema.js',
)) as typeof import('../../src/modules/identity/identity.schema.js');
const { categories, categoryTranslations, productImages, products, sellers } = (await built(
  'modules/catalog/catalog.schema.js',
)) as typeof import('../../src/modules/catalog/catalog.schema.js');
const { addresses, orderItems, orders, sellerOrders } = (await built(
  'modules/orders/orders.schema.js',
)) as typeof import('../../src/modules/orders/orders.schema.js');
const { PlacesService } = (await built(
  'modules/shipping/index.js',
)) as typeof import('../../src/modules/shipping/index.js');
const { shippingTerms } = (await built(
  'modules/shipping/shipping.schema.js',
)) as typeof import('../../src/modules/shipping/shipping.schema.js');
const { slugFrom } = (await built(
  'modules/catalog/slugs.js',
)) as typeof import('../../src/modules/catalog/slugs.js');

// The options type is a class, but the framework documents passing a plain object.
// eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment
const app = await NestFactory.createApplicationContext(AppModule, {
  logger: false,
  abortOnError: false,
}).catch((error: unknown) => stop(error instanceof Error ? error.message : String(error)));
const db = app.get(Db);
const media = app.get(MediaService);
const config = app.get<import('../../src/platform/config/config.js').Config>(CONFIG);
if (config.env !== 'development') {
  stop('The seed is for a development store: it runs only with NODE_ENV=development.');
}
// The files of a removed picture are deleted by a job.
await app.get(Jobs).start();

const seeded = (seed: number): typeof faker => {
  faker.seed(seed);
  return faker;
};

async function each<Item>(items: readonly Item[], work: (item: Item) => Promise<void>) {
  const waiting = [...items];
  const worker = async (): Promise<void> => {
    for (let item = waiting.shift(); item !== undefined; item = waiting.shift()) {
      // eslint-disable-next-line no-await-in-loop -- this is what keeps the number at once down
      await work(item);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
}

async function reset(): Promise<void> {
  await db.tx.delete(orders);
  const images = await db.tx.delete(productImages).returning({ mediaId: productImages.mediaId });
  await each(images, ({ mediaId }) => media.delete(mediaId));
  await db.tx.delete(products);
  await db.tx.update(categories).set({ parentId: null });
  await db.tx.delete(categories);
  await db.tx.delete(sellers);
  const isSeeded = like(users.email, `%@${DOMAIN}`);
  await db.tx
    .delete(authEvents)
    .where(inArray(authEvents.userId, db.tx.select({ id: users.id }).from(users).where(isSeeded)));
  await db.tx.delete(users).where(isSeeded);
  console.info(
    `Removed ${images.length} pictures, all orders, the catalogue and the accounts of the seed.`,
  );
}

const passwordHash = await new Passwords().hash(PASSWORD);

async function account(address: string, name: string, roles: Role[]): Promise<string> {
  const email = `${address}@${DOMAIN}`;
  const locale = config.store.defaultLocale;
  const created = await insertUser(db.tx, { email, name, locale, passwordHash, roles });
  if (created !== undefined) {
    // Otherwise a store with mail would ask addresses that do not exist for a confirmation.
    await markEmailVerified(db.tx, created);
    return created;
  }
  const existing = await findUserByEmail(db.tx, email);
  if (!existing) throw new Error(`${email} was neither created nor found.`);
  return existing.id;
}

const { currency, locales, defaultLocale } = config.store;
const digits =
  new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
    .maximumFractionDigits ?? 2;
const units = (amount: number): number => Math.round(amount * 10 ** digits);

const { regions } = await app.get(PlacesService).list(defaultLocale);
/** The chief town of a region mostly has its name. */
function placeOf(number: number): { readonly region: string | null; readonly city: string } {
  const region = regions[(number * 7) % Math.max(1, regions.length)];
  return region ? { region: region.code, city: region.name } : { region: null, city: 'Medina' };
}

async function shops(): Promise<string[]> {
  const made = Array.from({ length: SHOPS }, async (_, index) => {
    const number = index + 1;
    const random = seeded(number);
    const [person, name] = [random.person.fullName(), random.company.name()];
    const owner = await account(`seller${number}`, person, ['seller']);
    await db.tx
      .insert(sellers)
      .values({ ownerId: owner, name, slug: slugFrom(name) })
      .onConflictDoNothing({ target: sellers.ownerId });
    const [shop] = await db.tx
      .select({ id: sellers.id })
      .from(sellers)
      .where(eq(sellers.ownerId, owner));
    if (!shop) throw new Error(`${name} was neither created nor found.`);
    await db.tx
      .insert(shippingTerms)
      .values({
        sellerId: shop.id,
        ...placeOf(number),
        cityFeeMinor: units(4),
        regionFeeMinor: units(6),
        countryFeeMinor: units(8 + (number % 3)),
      })
      .onConflictDoNothing({ target: shippingTerms.sellerId });
    return shop.id;
  });
  return Promise.all(made);
}

async function category(
  slug: string,
  names: Names,
  position: number,
  parentId: string | null,
): Promise<string> {
  const [created] = await db.tx
    .insert(categories)
    .values({ slug, position, parentId })
    .onConflictDoNothing({ target: categories.slug })
    .returning({ id: categories.id });
  if (created) {
    const offered = (Object.entries(names) as [string, string][]).filter(([code]) =>
      config.store.locales.includes(code),
    );
    // A store that speaks none of the three still needs a name to show.
    const rows = offered.length > 0 ? offered : [[config.store.defaultLocale, names.en] as const];
    await db.tx
      .insert(categoryTranslations)
      .values(rows.map(([locale, name]) => ({ categoryId: created.id, locale, name })));
    return created.id;
  }
  const [existing] = await db.tx
    .select({ id: categories.id })
    .from(categories)
    .where(eq(categories.slug, slug));
  if (!existing) throw new Error(`The category ${slug} was neither created nor found.`);
  return existing.id;
}

async function tree(): Promise<ReadonlyMap<string, string>> {
  const made = await Promise.all(
    DEPARTMENTS.map(async (department, position) => {
      const parent = await category(department.slug, department.names, position, null);
      const within = Object.entries(department.within);
      return Promise.all(
        within.map(async ([slug, names], place) => {
          return [slug, await category(slug, names, place, parent)] as const;
        }),
      );
    }),
  );
  return new Map(made.flat());
}

async function customer(number: number): Promise<string> {
  const random = seeded(100 + number);
  const name = random.person.fullName();
  const id = await account(`customer${number}`, name, ['customer']);
  if ((await db.tx.$count(addresses, eq(addresses.userId, id))) === 0) {
    await db.tx.insert(addresses).values({ userId: id, ...deliveryOf(name, number) });
  }
  return id;
}

function deliveryOf(name: string, number: number) {
  const random = seeded(200 + number);
  return {
    name,
    phone: `+216${random.string.numeric({ length: 8, allowLeadingZeros: false })}`,
    line1: random.location.streetAddress(),
    line2: null,
    postalCode: random.location.zipCode('####'),
    ...placeOf(number),
  };
}

const HISTORY: readonly (readonly [PaymentStatus, ...SellerOrderStatus[]])[] = [
  ['paid', 'delivered', 'delivered'],
  ['to_collect', 'shipped', 'confirmed'],
  ['to_collect', 'pending'],
  ['paid', 'delivered', 'cancelled'],
  ['cancelled', 'cancelled'],
  ['to_collect', 'confirmed', 'pending'],
  ['unpaid', 'pending'],
  ['paid', 'delivered'],
];

/** What was bought before today, for the back office and the customers' own lists. */
async function history(customerIds: readonly string[], sellerIds: readonly string[]) {
  const onSale = await db.tx
    .select({
      id: products.id,
      sellerId: products.sellerId,
      name: products.name,
      locale: products.sourceLocale,
      price: products.priceMinor,
    })
    .from(products)
    .where(inArray(products.sellerId, [...sellerIds]))
    .orderBy(products.slug);
  const numbers = Array.from({ length: ORDERS }, (_, index) => index + 1);
  await each(numbers, async (number) => {
    const [paymentStatus = 'paid', ...statuses] = HISTORY[number % HISTORY.length] ?? [];
    const parts = statuses.flatMap((status, index) => {
      const sellerId = sellerIds[(number + index) % sellerIds.length] ?? '';
      const own = onSale.filter((one) => one.sellerId === sellerId);
      const items = [own[number % own.length], own[(number * 5 + 1) % own.length]]
        .filter((item) => item !== undefined)
        .filter((item, at, all) => all.indexOf(item) === at)
        .map((item, at) => ({ ...item, quantity: ((number + at) % 3) + 1 }));
      const subtotal = items.reduce((sum, { price, quantity }) => sum + price * quantity, 0);
      return items.length > 0 ? [{ status, sellerId, items, subtotal }] : [];
    });
    if (parts.length === 0) return;
    const userId = customerIds[number % customerIds.length] ?? '';
    const [person] = await db.tx
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, userId));
    // The youngest waits for its money still: the job that gives up on them leaves it alone.
    const createdAt = new Date(Date.now() - (ORDERS - number) * 61 * 3_600_000 - 3_600_000);
    const isTransfer = paymentStatus === 'unpaid';
    const subtotalMinor = parts.reduce((sum, { subtotal }) => sum + subtotal, 0);
    const shippingMinor = parts.length * units(8);
    await db.transaction(async () => {
      const [order] = await db.tx
        .insert(orders)
        .values({
          number: `SEED-${String(number).padStart(4, '0')}`,
          userId,
          locale: defaultLocale,
          paymentStatus,
          paymentMethod: isTransfer ? 'bank_transfer' : 'cash_on_delivery',
          paymentInstructions: isTransfer ? 'IBAN TN59 1000 6035 1835 9847 8831' : null,
          payBy: isTransfer ? new Date(Date.now() + 7 * 86_400_000) : null,
          delivery: deliveryOf(person?.name ?? '', number),
          currency,
          subtotalMinor,
          shippingMinor,
          totalMinor: subtotalMinor + shippingMinor,
          idempotencyKey: `seed-${number}`,
          createdAt,
        })
        .onConflictDoNothing({ target: orders.number })
        .returning({ id: orders.id });
      if (!order) return;
      for (const { sellerId, status, items, subtotal } of parts) {
        // eslint-disable-next-line no-await-in-loop -- one connection, and two shops at the most
        const [shop] = await db.tx
          .select({ name: sellers.name })
          .from(sellers)
          .where(eq(sellers.id, sellerId));
        // eslint-disable-next-line no-await-in-loop -- as above
        const [part] = await db.tx
          .insert(sellerOrders)
          .values({
            orderId: order.id,
            sellerId,
            shopName: shop?.name ?? '',
            status,
            subtotalMinor: subtotal,
            shippingMinor: units(8),
            createdAt,
          })
          .returning({ id: sellerOrders.id });
        if (!part) throw new Error('A part of an order was not stored.');
        // eslint-disable-next-line no-await-in-loop -- as above
        await db.tx.insert(orderItems).values(
          items.map(({ id: productId, name, locale, price, quantity }) => ({
            sellerOrderId: part.id,
            productId,
            name,
            locale,
            priceMinor: price,
            quantity,
          })),
        );
      }
    });
  });
}

async function product(
  item: SourceProduct,
  place: { readonly sellerId: string; readonly categoryId: string },
  source: Source,
): Promise<'added' | 'there'> {
  const slug = `${slugFrom(item.title)}-${item.id}`;
  const [existing] = await db.tx
    .select({ id: products.id })
    .from(products)
    .where(eq(products.slug, slug));
  if (existing) return 'there';

  const pictures = flags['no-images']
    ? []
    : await Promise.all(item.images.map((url) => source.image(url)));
  const stored = await Promise.all(pictures.map((bytes) => media.create({ bytes, ownerId: null })));

  await db.transaction(async () => {
    const [created] = await db.tx
      .insert(products)
      .values({
        ...place,
        slug,
        status: 'active',
        name: item.title,
        description: item.description,
        sourceLocale: locales.includes('en') ? 'en' : defaultLocale,
        brand: item.brand ?? null,
        priceMinor: units(item.price),
        currency,
        stock: item.stock,
        featured: item.id % 9 === 1,
        // Spread over the last weeks, so that "newest first" has an order.
        createdAt: new Date(Date.now() - ((item.id * 37) % 194) * 5 * 3_600_000),
      })
      .returning({ id: products.id });
    if (!created) throw new Error(`${slug} was not stored.`);
    if (stored.length === 0) return;
    await db.tx
      .insert(productImages)
      .values(
        stored.map(({ id: mediaId }, position) => ({ productId: created.id, mediaId, position })),
      );
  });
  return 'added';
}

try {
  if (flags.reset) await reset();

  await account('admin', 'Amina Ben Salah', ['admin']);
  await account('manager', 'Karim Trabelsi', ['manager']);
  const customerIds = await Promise.all(
    Array.from({ length: CUSTOMERS }, (_, index) => customer(index + 1)),
  );
  const sellerIds = await shops();
  const categoryIds = await tree();

  const source = new Source(flags.offline);
  const items = (await source.products()).slice(0, count);
  const outcome = { added: 0, there: 0 };
  await each(items, async (item) => {
    const categoryId = categoryIds.get(item.category);
    const sellerId = sellerIds[item.id % sellerIds.length];
    if (categoryId === undefined || sellerId === undefined) {
      throw new Error(`The seed has no place for the category ${item.category}.`);
    }
    outcome[await product(item, { categoryId, sellerId }, source)] += 1;
  });

  await history(customerIds, sellerIds);

  console.info(`${outcome.added} products added, ${outcome.there} were there already.`);
  console.info(`Everyone's password is ${PASSWORD}`);
  console.info(`  admin@${DOMAIN}, manager@${DOMAIN}`);
  console.info(`  seller1@${DOMAIN} to seller${SHOPS}@${DOMAIN}`);
  console.info(`  customer1@${DOMAIN} to customer${CUSTOMERS}@${DOMAIN}`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await app.close();
}

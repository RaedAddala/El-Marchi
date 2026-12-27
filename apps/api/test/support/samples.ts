import { listQuerySchema, PROBLEM_CODES, searchQuerySchema, type Page } from '@el-marchi/contracts';
import { Controller, Get, Patch, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { count, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import * as z from 'zod';
import { Public } from '../../src/platform/auth/access.js';
import { Db } from '../../src/platform/db/db.js';
import { containsText, pageWindow, sortOrder, toPage } from '../../src/platform/db/listing.js';
import { PublicCache } from '../../src/platform/http/caching.js';
import { IfMatch, Versioned } from '../../src/platform/http/preconditions.js';
import { ProblemException } from '../../src/platform/http/problem.js';
import { resource } from '../../src/platform/http/resource.js';
import { Returns } from '../../src/platform/http/response.js';
import { IdempotencyKey, ValidBody } from '../../src/platform/http/validation.js';
import { RequestLocale } from '../../src/platform/i18n/request-locale.js';
import { settings } from '../../src/platform/settings/settings.schema.js';

function OpenToAll(): ClassDecorator {
  return ({ prototype }) => {
    for (const [name, descriptor] of Object.entries(
      Object.getOwnPropertyDescriptors(prototype as object),
    )) {
      if (name !== 'constructor') Public()(prototype as object, name, descriptor);
    }
  };
}

const createSampleSchema = z.object({
  key: z.string().min(3).max(20),
  value: z.string().min(1),
  quantity: z.int().min(1).default(1),
});
type CreateSample = z.output<typeof createSampleSchema>;

const sampleSchema = z.object({ id: z.uuid(), key: z.string(), value: z.string() });
type Sample = z.infer<typeof sampleSchema>;

const sampleSummarySchema = z.object({ key: z.string(), value: z.string() });
type SampleSummary = z.infer<typeof sampleSummarySchema>;

const listSamplesSchema = z.object({
  ...listQuerySchema(['key', 'value']).shape,
  ...searchQuerySchema.shape,
});
type ListSamples = z.output<typeof listSamplesSchema>;

const createPairSchema = z.object({ first: z.string(), second: z.string(), fail: z.boolean() });

const outcomeSchema = z.object({ ok: z.literal(true) });
type Outcome = z.infer<typeof outcomeSchema>;
const keySchema = z.object({ key: z.string() });
const localeSchema = z.object({ locale: z.string() });
const revisionSchema = z.object({ version: z.int() });

export const KNOWN_ID = '0199c0de-0000-7000-8000-000000000001';

export const CURRENT_VERSION = 3;

const samples = resource({ path: 'samples', schema: sampleSchema });

/** Hold it, in the test's database, to keep the slow request in flight. */
export const SLOW_SAMPLE_LOCK = 4711;

@OpenToAll()
@Controller(samples.path)
export class SamplesController {
  constructor(private readonly db: Db) {}

  @samples.Create({ body: createSampleSchema })
  async create(body: CreateSample): Promise<Sample & { quantity: number }> {
    await this.db.tx.insert(settings).values({ key: body.key, value: body.value });
    return { id: randomUUID(), key: body.key, value: body.value, quantity: body.quantity };
  }

  @samples.List({ query: listSamplesSchema, item: sampleSummarySchema })
  async list(query: ListSamples): Promise<Page<SampleSummary>> {
    const matches = containsText(query.q, [settings.key]);
    const rows = await this.db.tx
      .select({ key: settings.key, value: settings.value })
      .from(settings)
      .where(matches)
      .orderBy(...sortOrder(query, { key: settings.key, value: settings.value }, settings.key))
      .limit(pageWindow(query).limit)
      .offset(pageWindow(query).offset);
    const [total] = await this.db.tx.select({ total: count() }).from(settings).where(matches);
    return toPage(
      rows.map((row) => ({ key: row.key, value: String(row.value) })),
      { total: total?.total ?? 0 },
      query,
    );
  }

  /**
   * Declared before the routes below on purpose: `/samples/wide` must not be taken for an id.
   */
  @samples.Read()
  read(id: string): Sample {
    if (id !== KNOWN_ID) throw new ProblemException(404, 'sample_not_found');
    return { id, key: 'known', value: 'sample' };
  }

  @samples.Delete()
  remove(_id: string) {
    return { ignored: 'a 204 has no body' };
  }

  @Post('pairs')
  @Returns(outcomeSchema, 201)
  async createPair(
    @ValidBody(createPairSchema) body: z.output<typeof createPairSchema>,
  ): Promise<Outcome> {
    await this.db.transaction(async () => {
      await this.db.tx.insert(settings).values({ key: body.first, value: 'pair' });
      if (body.fail) throw new ProblemException(422, 'pair_refused');
      await this.db.tx.insert(settings).values({ key: body.second, value: 'pair' });
    });
    return { ok: true };
  }

  @Post('payments')
  @Returns(keySchema, 201)
  pay(@IdempotencyKey() key: string) {
    return { key };
  }

  @Get('locale')
  @Returns(localeSchema)
  locale(@RequestLocale() locale: string) {
    return { locale };
  }

  @Get('wide')
  @Returns(sampleSummarySchema)
  wide() {
    return { key: 'wide', value: 'row', passwordHash: 'never sent' };
  }

  @Get('wrong')
  @Returns(sampleSummarySchema)
  wrong(): SampleSummary {
    const stored: unknown = 42;
    return { key: 'wrong', value: stored as string };
  }

  @Get('crash')
  @Returns(outcomeSchema)
  crash(): never {
    throw new Error('connection string postgres://user:hunter2@db/internal');
  }

  @Get('limited')
  @Returns(outcomeSchema)
  @Throttle({ default: { limit: 2, ttl: 60_000 } })
  limited(): Outcome {
    return { ok: true };
  }

  @Get('slow')
  @Returns(outcomeSchema)
  async slow(): Promise<Outcome> {
    await this.db.transaction(() =>
      this.db.tx.execute(sql`select pg_advisory_xact_lock(${SLOW_SAMPLE_LOCK})`),
    );
    return { ok: true };
  }

  @Get('endless')
  @Returns(outcomeSchema)
  async endless(): Promise<Outcome> {
    await this.db.tx.execute(sql`select pg_sleep(60)`);
    return { ok: true };
  }

  @Get('cacheable')
  @Returns(localeSchema)
  @PublicCache({ maxAge: 60 })
  cacheable(@RequestLocale() locale: string) {
    return { locale };
  }

  @Get('revision')
  @Returns(revisionSchema)
  @Versioned()
  revision() {
    return { version: CURRENT_VERSION };
  }

  @Patch('revision')
  @Returns(revisionSchema)
  @Versioned()
  updateRevision(@IfMatch() version: number) {
    if (version !== CURRENT_VERSION)
      throw new ProblemException(412, PROBLEM_CODES.preconditionFailed);
    return { version: CURRENT_VERSION + 1 };
  }
}

@Controller('undecided')
export class UndecidedController {
  @Get('open')
  @Returns(outcomeSchema)
  open(): Outcome {
    return { ok: true };
  }
}

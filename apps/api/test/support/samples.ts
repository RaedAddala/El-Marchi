import {
  listQuerySchema,
  pageQuerySchema,
  PROBLEM_CODES,
  searchQuerySchema,
  slugSchema,
  type Page,
  type PageQuery,
} from '@el-marchi/contracts';
import { Controller, Delete, Get, Patch, Post, Put } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { and, count, eq, like, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import * as z from 'zod';
import { Db } from '../../src/platform/db/db.js';
import { containsText, pageWindow, sortOrder, toPage } from '../../src/platform/db/listing.js';
import { PublicCache } from '../../src/platform/http/caching.js';
import {
  describeRouteOfParameter,
  Operation,
  Problems,
  Tag,
} from '../../src/platform/http/contract.js';
import { IfMatch, Versioned } from '../../src/platform/http/preconditions.js';
import { ProblemException } from '../../src/platform/http/problem.js';
import { resource } from '../../src/platform/http/resource.js';
import { Returns } from '../../src/platform/http/response.js';
import {
  IdempotencyKey,
  IdParam,
  ValidBody,
  ValidQuery,
} from '../../src/platform/http/validation.js';
import { RequestLocale } from '../../src/platform/i18n/request-locale.js';
import { settings } from '../../src/platform/settings/settings.schema.js';

// Routes that exist only in tests. They use the platform the way a feature
// module will, on the one table the platform owns: every record here is a
// settings row. A resource declares its rows with `resource()`; what is not a
// row of a resource is written by hand.

// ---------------------------------------------------------------------------
// Samples: a plain resource, and the hand-written routes around it.
// ---------------------------------------------------------------------------

export const createSampleSchema = z
  .object({
    key: z.string().min(3).max(20),
    value: z.string().min(1),
    quantity: z.int().min(1).default(1),
  })
  .meta({ id: 'CreateSample' });
type CreateSample = z.output<typeof createSampleSchema>;

export const sampleSchema = z
  .object({ id: z.uuid(), key: z.string(), value: z.string() })
  .meta({ id: 'Sample' });
type Sample = z.infer<typeof sampleSchema>;

const sampleSummarySchema = z
  .object({ key: z.string(), value: z.string() })
  .meta({ id: 'SampleSummary' });
type SampleSummary = z.infer<typeof sampleSummarySchema>;

export const listSamplesSchema = listQuerySchema(['key', 'value']).extend(searchQuerySchema.shape);
type ListSamples = z.output<typeof listSamplesSchema>;

const createPairSchema = z
  .object({ first: z.string(), second: z.string(), fail: z.boolean() })
  .meta({ id: 'CreateSamplePair' });

const outcomeSchema = z.object({ ok: z.literal(true) }).meta({ id: 'SampleOutcome' });
type Outcome = z.infer<typeof outcomeSchema>;
const keySchema = z.object({ key: z.string() }).meta({ id: 'SampleKey' });
const localeSchema = z.object({ locale: z.string() }).meta({ id: 'SampleLocale' });
const revisionSchema = z.object({ version: z.int() }).meta({ id: 'SampleRevision' });

export const KNOWN_ID = '0199c0de-0000-7000-8000-000000000001';

/** The version of the one hand-written record that has one; an edit must name it. */
export const CURRENT_VERSION = 3;

const samples = resource({ name: 'Sample', plural: 'samples', schema: sampleSchema });

/** The advisory lock the slow route waits for. Hold it, in the test's database, to keep that request in flight. */
export const SLOW_SAMPLE_LOCK = 4711;

@Tag('Samples', 'Routes that exist only in tests.')
@Controller(samples.path)
export class SamplesController {
  constructor(private readonly db: Db) {}

  /** A plain insert: sending the same key twice violates the primary key. */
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
      total?.total ?? 0,
      query,
    );
  }

  /**
   * Declared before the hand-written routes below it on purpose: `/samples/wide`
   * is not taken for an id, because a literal segment is matched first.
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

  /** Writes two rows in one transaction and fails after the first when asked to. */
  @Post('pairs')
  @Operation('createSamplePair', 'Create two samples or none')
  @Returns(outcomeSchema, 201)
  @Problems(422)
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
  @Operation('paySample', 'Start a payment that must not repeat')
  @Returns(keySchema, 201)
  pay(@IdempotencyKey() key: string) {
    return { key };
  }

  @Get('locale')
  @Operation('getSampleLocale', 'The language the request is answered in')
  @Returns(localeSchema)
  locale(@RequestLocale() locale: string) {
    return { locale };
  }

  /** Returns more than its contract lists. */
  @Get('wide')
  @Operation('getWideSample', 'A sample with more fields than its contract')
  @Returns(sampleSummarySchema)
  wide() {
    return { key: 'wide', value: 'row', passwordHash: 'never sent' };
  }

  /**
   * Returns something its contract forbids. The compiler refuses that where it
   * can see it; a value read from somewhere it cannot see, as here, is caught
   * when the answer is checked.
   */
  @Get('wrong')
  @Operation('getWrongSample', 'A sample that breaks its contract')
  @Returns(sampleSummarySchema)
  wrong(): SampleSummary {
    const stored: unknown = 42;
    return { key: 'wrong', value: stored as string };
  }

  @Get('crash')
  @Operation('getCrashingSample', 'An unexpected error')
  @Returns(outcomeSchema)
  crash(): never {
    throw new Error('connection string postgres://user:hunter2@db/internal');
  }

  @Get('limited')
  @Operation('getLimitedSample', 'A route with a tight rate limit')
  @Returns(outcomeSchema)
  @Throttle({ default: { limit: 2, ttl: 60_000 } })
  limited(): Outcome {
    return { ok: true };
  }

  /**
   * Waits, in the database, for as long as a test holds {@link SLOW_SAMPLE_LOCK}:
   * the test decides when the request ends, so it can stop the application
   * while the request is served, however slow the machine is.
   */
  @Get('slow')
  @Operation('getSlowSample', 'A route that waits until it is let go')
  @Returns(outcomeSchema)
  async slow(): Promise<Outcome> {
    await this.db.transaction(() =>
      this.db.tx.execute(sql`select pg_advisory_xact_lock(${SLOW_SAMPLE_LOCK})`),
    );
    return { ok: true };
  }

  /** A public read that opted into caching, in the language of the request. */
  @Get('cacheable')
  @Operation('getCacheableSample', 'A public read that may be cached')
  @Returns(localeSchema)
  @PublicCache({ maxAge: 60 })
  cacheable(@RequestLocale() locale: string) {
    return { locale };
  }

  /** A versioned read that is no row of a resource: there is one revision, without an id. */
  @Get('revision')
  @Operation('getSampleRevision', 'A hand-written read that sends its version')
  @Returns(revisionSchema)
  @Versioned()
  revision() {
    return { version: CURRENT_VERSION };
  }

  /** The edit that goes with it: it must name the version it read, and answers with the next. */
  @Patch('revision')
  @Operation('updateSampleRevision', 'A hand-written edit that must name the version it read')
  @Returns(revisionSchema)
  @Versioned()
  updateRevision(@IfMatch() version: number) {
    if (version !== CURRENT_VERSION)
      throw new ProblemException(412, PROBLEM_CODES.preconditionFailed);
    return { version: CURRENT_VERSION + 1 };
  }
}

// ---------------------------------------------------------------------------
// Sample drafts: a resource several people may edit, so it carries a version,
// with every row of the template; and its notes, a resource nested in it.
// ---------------------------------------------------------------------------

export const sampleDraftSchema = z
  .object({
    id: z.uuid(),
    slug: slugSchema,
    title: z.string(),
    status: z.enum(['draft', 'published']),
    version: z.int().min(1),
    /** The language of the request that published it. */
    publishedIn: z.string().optional(),
    /** Why it was sent back to draft. */
    sentBackFor: z.string().optional(),
  })
  .meta({ id: 'SampleDraft' });
type SampleDraft = z.infer<typeof sampleDraftSchema>;

const createSampleDraftSchema = z
  .object({ slug: slugSchema, title: z.string().min(1) })
  .meta({ id: 'CreateSampleDraft' });
type CreateSampleDraft = z.infer<typeof createSampleDraftSchema>;

const updateSampleDraftSchema = z
  .object({ title: z.string().min(1).optional() })
  .meta({ id: 'UpdateSampleDraft' });
type UpdateSampleDraft = z.infer<typeof updateSampleDraftSchema>;

const sendBackSampleDraftSchema = z
  .object({ reason: z.string().min(1) })
  .meta({ id: 'SendBackSampleDraft' });
type SendBackSampleDraft = z.infer<typeof sendBackSampleDraftSchema>;

const listSampleDraftsSchema = listQuerySchema(['title']);
type ListSampleDrafts = z.output<typeof listSampleDraftsSchema>;

const sampleNoteSchema = z.object({ id: z.uuid(), text: z.string() }).meta({ id: 'SampleNote' });
type SampleNote = z.infer<typeof sampleNoteSchema>;

const createSampleNoteSchema = z
  .object({ text: z.string().min(1) })
  .meta({ id: 'CreateSampleNote' });
type CreateSampleNote = z.infer<typeof createSampleNoteSchema>;

const updateSampleNoteSchema = z
  .object({ text: z.string().min(1).optional() })
  .meta({ id: 'UpdateSampleNote' });
type UpdateSampleNote = z.infer<typeof updateSampleNoteSchema>;

const drafts = resource({
  name: 'SampleDraft',
  plural: 'sample-drafts',
  schema: sampleDraftSchema,
});
const notes = resource({
  name: 'SampleNote',
  plural: 'notes',
  schema: sampleNoteSchema,
  within: drafts,
});

const DRAFT_ROWS = 'sample-draft:';
const NOTE_ROWS = 'sample-note:';

const isDraft = like(settings.key, `${DRAFT_ROWS}%`);
const draftIs = (id: string) => eq(settings.key, `${DRAFT_ROWS}${id}`);
const versionIs = (version: number) => sql`(${settings.value}->>'version')::int = ${version}`;
/** The stored record with these fields replaced and its version raised by one. */
const changedBy = (changes: { [Field in keyof SampleDraft]?: SampleDraft[Field] | undefined }) =>
  sql`${settings.value} || ${JSON.stringify(changes)}::jsonb || jsonb_build_object('version', (${settings.value}->>'version')::int + 1)`;

const noteIs = (draftId: string, id: string) =>
  and(like(settings.key, `${NOTE_ROWS}${draftId}:%`), sql`${settings.value}->>'id' = ${id}`);

async function findDraft(db: Db, id: string): Promise<SampleDraft> {
  const [row] = await db.tx.select({ value: settings.value }).from(settings).where(draftIs(id));
  if (!row) throw new ProblemException(404, 'sample_draft_not_found');
  return row.value as SampleDraft;
}

@Tag('Samples', 'Routes that exist only in tests.')
@Controller(drafts.path)
export class SampleDraftsController {
  constructor(private readonly db: Db) {}

  @drafts.List({ query: listSampleDraftsSchema })
  async list(query: ListSampleDrafts): Promise<Page<SampleDraft>> {
    const rows = await this.db.tx
      .select({ value: settings.value })
      .from(settings)
      .where(isDraft)
      .orderBy(...sortOrder(query, { title: sql`${settings.value}->>'title'` }, settings.key))
      .limit(pageWindow(query).limit)
      .offset(pageWindow(query).offset);
    const [total] = await this.db.tx.select({ total: count() }).from(settings).where(isDraft);
    return toPage(
      rows.map((row) => row.value as SampleDraft),
      total?.total ?? 0,
      query,
    );
  }

  @drafts.Create({ body: createSampleDraftSchema })
  async create(body: CreateSampleDraft): Promise<SampleDraft> {
    const draft: SampleDraft = { id: randomUUID(), ...body, status: 'draft', version: 1 };
    await this.db.tx.insert(settings).values({ key: `${DRAFT_ROWS}${draft.id}`, value: draft });
    return draft;
  }

  @drafts.ReadBySlug()
  async readBySlug(slug: string): Promise<SampleDraft> {
    const [row] = await this.db.tx
      .select({ value: settings.value })
      .from(settings)
      .where(and(isDraft, sql`${settings.value}->>'slug' = ${slug}`));
    if (!row) throw new ProblemException(404, 'sample_draft_not_found');
    return row.value as SampleDraft;
  }

  @drafts.Read({ versioned: true })
  read(id: string): Promise<SampleDraft> {
    return findDraft(this.db, id);
  }

  /**
   * The version the client read is compared in the statement that writes, so
   * of two edits that read the same version only one can win.
   */
  @drafts.Update({ body: updateSampleDraftSchema, versioned: true })
  async update(id: string, body: UpdateSampleDraft, version: number): Promise<SampleDraft> {
    const [row] = await this.db.tx
      .update(settings)
      .set({ value: changedBy(body) })
      .where(and(draftIs(id), versionIs(version)))
      .returning({ value: settings.value });
    if (row) return row.value as SampleDraft;
    // Nothing was written: the draft is gone, or someone changed it since.
    await findDraft(this.db, id);
    throw new ProblemException(412, PROBLEM_CODES.preconditionFailed);
  }

  @drafts.Delete({ versioned: true })
  async remove(id: string, version: number): Promise<void> {
    const removed = await this.db.tx
      .delete(settings)
      .where(and(draftIs(id), versionIs(version)))
      .returning({ key: settings.key });
    if (removed.length > 0) return;
    await findDraft(this.db, id);
    throw new ProblemException(412, PROBLEM_CODES.preconditionFailed);
  }

  /** A change of state, allowed from one state only; what else it needs follows the id. */
  @drafts.Action('publish')
  async publish(id: string, @RequestLocale() locale: string): Promise<SampleDraft> {
    const [row] = await this.db.tx
      .update(settings)
      .set({ value: changedBy({ status: 'published', publishedIn: locale }) })
      .where(and(draftIs(id), sql`${settings.value}->>'status' = 'draft'`))
      .returning({ value: settings.value });
    if (row) return row.value as SampleDraft;
    await findDraft(this.db, id);
    throw new ProblemException(409, 'sample_draft_not_a_draft');
  }

  @drafts.Action('send-back', { body: sendBackSampleDraftSchema })
  async sendBack(id: string, body: SendBackSampleDraft): Promise<SampleDraft> {
    const [row] = await this.db.tx
      .update(settings)
      .set({ value: changedBy({ status: 'draft', sentBackFor: body.reason }) })
      .where(and(draftIs(id), sql`${settings.value}->>'status' = 'published'`))
      .returning({ value: settings.value });
    if (row) return row.value as SampleDraft;
    await findDraft(this.db, id);
    throw new ProblemException(409, 'sample_draft_not_published');
  }
}

@Tag('Samples', 'Routes that exist only in tests.')
@Controller(notes.path)
export class SampleNotesController {
  constructor(private readonly db: Db) {}

  @notes.List({ query: pageQuerySchema })
  async list(draftId: string, query: PageQuery): Promise<Page<SampleNote>> {
    await findDraft(this.db, draftId);
    const ofDraft = like(settings.key, `${NOTE_ROWS}${draftId}:%`);
    const rows = await this.db.tx
      .select({ value: settings.value })
      .from(settings)
      .where(ofDraft)
      .orderBy(settings.updatedAt, settings.key)
      .limit(pageWindow(query).limit)
      .offset(pageWindow(query).offset);
    const [total] = await this.db.tx.select({ total: count() }).from(settings).where(ofDraft);
    return toPage(
      rows.map((row) => row.value as SampleNote),
      total?.total ?? 0,
      query,
    );
  }

  /**
   * A write that must not repeat: the key is stored with the note, under the
   * primary key, so a second attempt with the same key finds the first note.
   */
  @notes.Create({ body: createSampleNoteSchema, idempotent: true })
  async create(draftId: string, body: CreateSampleNote, key: string): Promise<SampleNote> {
    await findDraft(this.db, draftId);
    const row = `${NOTE_ROWS}${draftId}:${key}`;
    const note: SampleNote = { id: randomUUID(), text: body.text };
    await this.db.tx.insert(settings).values({ key: row, value: note }).onConflictDoNothing();
    const [stored] = await this.db.tx
      .select({ value: settings.value })
      .from(settings)
      .where(eq(settings.key, row));
    return (stored?.value ?? note) as SampleNote;
  }

  @notes.Read()
  async read(draftId: string, id: string): Promise<SampleNote> {
    const [row] = await this.db.tx
      .select({ value: settings.value })
      .from(settings)
      .where(noteIs(draftId, id));
    if (!row) throw new ProblemException(404, 'sample_note_not_found');
    return row.value as SampleNote;
  }

  /** Nobody edits a note together: it has no version, and its edit needs no `If-Match`. */
  @notes.Update({ body: updateSampleNoteSchema })
  async update(draftId: string, id: string, body: UpdateSampleNote): Promise<SampleNote> {
    const [row] = await this.db.tx
      .update(settings)
      .set({ value: sql`${settings.value} || ${JSON.stringify(body)}::jsonb` })
      .where(noteIs(draftId, id))
      .returning({ value: settings.value });
    if (!row) throw new ProblemException(404, 'sample_note_not_found');
    return row.value as SampleNote;
  }

  @notes.Delete()
  async remove(draftId: string, id: string): Promise<void> {
    const removed = await this.db.tx
      .delete(settings)
      .where(noteIs(draftId, id))
      .returning({ key: settings.key });
    if (removed.length === 0) throw new ProblemException(404, 'sample_note_not_found');
  }
}

/**
 * Every sample route that can be described. The nested resource comes first
 * on purpose: `/sample-drafts/by-slug/:slug` must still win over
 * `/sample-drafts/:sampleDraftId/notes`, which is registered before it.
 */
export const SAMPLE_CONTROLLERS = [
  SampleNotesController,
  SampleDraftsController,
  SamplesController,
];

// ---------------------------------------------------------------------------
// Routes that the API description refuses. Mounted only by the test that
// checks each is refused, and for what.
// ---------------------------------------------------------------------------

/** A header nobody described: a request decorator that left the description out. */
function UndescribedHeader(): ParameterDecorator {
  return (target, method) => {
    describeRouteOfParameter(target, method, {
      parameter: { name: 'X-Sample', in: 'header', required: false, schema: z.string() },
    });
  };
}

@Controller('undescribed')
export class UndescribedController {
  @Get()
  bare() {
    return {};
  }
}

/** Routes that leave out something the description needs. */
@Tag('Incomplete', 'Routes that are described only in part.')
@Controller('incomplete')
export class IncompleteController {
  @Get('no-operation')
  @Returns(outcomeSchema)
  noOperation(): Outcome {
    return { ok: true };
  }

  @Get('no-response')
  @Operation('getNoResponse', 'A route that declares no response')
  noResponse() {
    return { ok: true };
  }

  @Get('badly-named')
  @Operation('Sample_get', 'A route whose operation id has the wrong form')
  @Returns(outcomeSchema)
  badlyNamed(): Outcome {
    return { ok: true };
  }

  @Get('same-id')
  @Operation('getSample', 'A route that reuses an operation id')
  @Returns(outcomeSchema)
  sameId(): Outcome {
    return { ok: true };
  }

  @Get('unnamed')
  @Operation('getUnnamedSample', 'A route whose response contract has no name')
  @Returns(z.object({ ok: z.boolean() }))
  unnamed() {
    return { ok: true };
  }

  @Get('by-slug/:slug')
  @Operation('getIncompleteBySlug', 'A route with a path parameter nobody described')
  @Returns(outcomeSchema)
  @Problems(404)
  bySlug(): Outcome {
    return { ok: true };
  }

  @Post('cached-write')
  @Operation('saveCachedSample', 'A write that asks to be cached')
  @Returns(outcomeSchema)
  @PublicCache({ maxAge: 60 })
  cachedWrite(): Outcome {
    return { ok: true };
  }

  @Get('undescribed-filter')
  @Operation('listFilteredSamples', 'A list with a filter the contract says nothing about')
  @Returns(outcomeSchema)
  undescribedFilter(
    @ValidQuery(pageQuerySchema.extend({ colour: z.string().optional() })) _query: PageQuery,
  ): Outcome {
    return { ok: true };
  }

  @Get('undescribed-header')
  @Operation('getSampleByHeader', 'A route that reads a header nobody described')
  @Returns(outcomeSchema)
  undescribedHeader(@UndescribedHeader() _header: string): Outcome {
    return { ok: true };
  }

  @Post('empty-with-body')
  @Operation('clearSample', 'An answer that has no body and declares one')
  @Returns(outcomeSchema, 204)
  emptyWithBody(): Outcome {
    return { ok: true };
  }

  @Get('versioned-cache')
  @Operation('getVersionedCachedSample', 'A read that would write the ETag twice')
  @Returns(revisionSchema)
  @Versioned()
  @PublicCache({ maxAge: 60 })
  versionedCache() {
    return { version: CURRENT_VERSION };
  }
}

/** Routes that can be described, and break a rule of the resource template. */
@Tag('Irregular', 'Routes that break the resource template.')
@Controller('irregular')
export class IrregularController {
  @Put('replaced')
  @Operation('replaceIrregularSample', 'An edit that replaces the whole record')
  @Returns(outcomeSchema)
  replaced(): Outcome {
    return { ok: true };
  }

  @Delete('loud')
  @Operation('deleteLoudSample', 'A delete that answers with a body')
  @Returns(outcomeSchema)
  loud(): Outcome {
    return { ok: true };
  }

  @Get('made')
  @Operation('createMadeSample', 'A read named as if it created something')
  @Returns(outcomeSchema)
  made(): Outcome {
    return { ok: true };
  }

  @Post('fetched')
  @Operation('getFetchedSample', 'A write named as if it only read')
  @Returns(outcomeSchema)
  fetched(): Outcome {
    return { ok: true };
  }

  @Get('archived')
  @Operation('archiveIrregularSample', 'An action that is not a POST')
  @Returns(outcomeSchema)
  archived(): Outcome {
    return { ok: true };
  }

  @Post('quiet')
  @Operation('createQuietSample', 'A create that does not answer 201')
  @Returns(outcomeSchema)
  quiet(): Outcome {
    return { ok: true };
  }

  // "constructor" is also the name of something every object has.
  @Get('built')
  @Operation('constructorSample', 'A read whose verb is no verb of the template')
  @Returns(outcomeSchema)
  built(): Outcome {
    return { ok: true };
  }

  @Get('things/:id')
  @Operation('getIrregularThing', 'A read by id that never says the id may be unknown')
  @Returns(outcomeSchema)
  thing(@IdParam() _id: string): Outcome {
    return { ok: true };
  }
}

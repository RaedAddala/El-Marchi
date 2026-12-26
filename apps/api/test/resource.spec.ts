import {
  IDEMPOTENCY_KEY_HEADER,
  PROBLEM_CODES,
  problemSchema,
  type Page,
} from '@el-marchi/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type * as z from 'zod';
import { IF_MATCH_HEADER, versionTag } from '../src/platform/http/preconditions.js';
import { startTestApp, type TestApp } from './support/app.js';
import { SAMPLE_CONTROLLERS, type sampleDraftSchema } from './support/samples.js';

type Draft = z.infer<typeof sampleDraftSchema>;

const DRAFTS = '/api/v1/sample-drafts';
const UNKNOWN_ID = '0199c0de-0000-7000-8000-00000000ffff';

describe('a resource declared with resource(), seen through sample routes', () => {
  let api: TestApp;

  const create = async (slug: string, title = 'A draft'): Promise<Draft> => {
    const response = await api.http.post(DRAFTS).send({ slug, title }).expect(201);
    return response.body as Draft;
  };
  const read = async (id: string): Promise<Draft> => {
    const response = await api.http.get(`${DRAFTS}/${id}`).expect(200);
    return response.body as Draft;
  };
  const codeOf = (body: unknown): string => problemSchema.parse(body).code;

  beforeAll(async () => {
    api = await startTestApp({ controllers: SAMPLE_CONTROLLERS });
  });

  afterAll(async () => {
    await api.close();
  });

  describe('Create', () => {
    it('answers 201 with the resource and where it is', async () => {
      const response = await api.http
        .post(DRAFTS)
        .send({ slug: 'first-draft', title: 'First' })
        .expect(201);

      const draft = response.body as Draft;
      expect(draft).toEqual({
        id: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown,
        slug: 'first-draft',
        title: 'First',
        status: 'draft',
        version: 1,
      });
      expect(response.headers['location']).toBe(`${DRAFTS}/${draft.id}`);
      await api.http.get(response.headers['location'] ?? '').expect(200);
    });

    it('answers 400 to a body the contract refuses', async () => {
      const response = await api.http.post(DRAFTS).send({ slug: 'Not A Slug' }).expect(400);

      const problem = problemSchema.parse(response.body);
      expect(problem.code).toBe(PROBLEM_CODES.validationFailed);
      expect(problem.errors?.map((error) => `${error.in}:${error.path}`)).toEqual([
        'body:slug',
        'body:title',
      ]);
    });
  });

  describe('List', () => {
    it('answers 200 with a page, sorted as asked', async () => {
      await create('list-b', 'Zebra list');
      await create('list-a', 'Apple list');

      const response = await api.http
        .get(DRAFTS)
        .query({ sort: 'title', order: 'desc', pageSize: 100 })
        .expect(200);

      const page = response.body as Page<Draft>;
      expect(page).toMatchObject({ page: 1, pageSize: 100 });
      expect(page.total).toBe(page.items.length);
      const titles = page.items.map((draft) => draft.title);
      expect(titles.indexOf('Zebra list')).toBeLessThan(titles.indexOf('Apple list'));
    });

    it('answers 400 to a query the contract refuses', async () => {
      const response = await api.http.get(DRAFTS).query({ sort: 'version' }).expect(400);

      expect(problemSchema.parse(response.body).errors).toMatchObject([
        { path: 'sort', in: 'query' },
      ]);
    });
  });

  describe('Read', () => {
    it('answers 200 with the resource', async () => {
      const draft = await create('read-me');

      const response = await api.http.get(`${DRAFTS}/${draft.id}`).expect(200);

      expect(response.body).toEqual(draft);
    });

    it('answers 400 to text that is not an id and 404 to an id nothing has', async () => {
      const malformed = await api.http.get(`${DRAFTS}/42`).expect(400);
      const unknown = await api.http.get(`${DRAFTS}/${UNKNOWN_ID}`).expect(404);

      expect(codeOf(malformed.body)).toBe(PROBLEM_CODES.invalidId);
      expect(codeOf(unknown.body)).toBe('sample_draft_not_found');
    });
  });

  describe('ReadBySlug', () => {
    it('answers 200 with the resource', async () => {
      const draft = await create('found-by-slug');

      const response = await api.http.get(`${DRAFTS}/by-slug/found-by-slug`).expect(200);

      expect(response.body).toEqual(draft);
    });

    it('answers 400 to text that could not be a slug, naming the parameter', async () => {
      const response = await api.http.get(`${DRAFTS}/by-slug/Not_A_Slug`).expect(400);

      const problem = problemSchema.parse(response.body);
      expect(problem.code).toBe(PROBLEM_CODES.validationFailed);
      expect(problem.errors).toEqual([
        { path: 'slug', in: 'path', code: 'invalid_format', params: expect.anything() as unknown },
      ]);
    });

    it('answers 404 to a slug nothing has', async () => {
      const response = await api.http.get(`${DRAFTS}/by-slug/nobody-has-this`).expect(404);

      expect(codeOf(response.body)).toBe('sample_draft_not_found');
    });
  });

  describe('a versioned resource', () => {
    it('sends its version as the ETag of a read', async () => {
      const draft = await create('tagged');

      const response = await api.http.get(`${DRAFTS}/${draft.id}`).expect(200);

      expect(response.headers['etag']).toBe(versionTag(1));
      expect(response.headers['cache-control']).toBe('no-store');
    });

    it('accepts the ETag of a read as the If-Match of an update, and sends the new one', async () => {
      const draft = await create('edited', 'Before');
      const first = await api.http.get(`${DRAFTS}/${draft.id}`).expect(200);

      const response = await api.http
        .patch(`${DRAFTS}/${draft.id}`)
        .set(IF_MATCH_HEADER, first.headers['etag'] ?? '')
        .send({ title: 'After' })
        .expect(200);

      expect(response.body).toEqual({ ...draft, title: 'After', version: 2 });
      expect(response.headers['etag']).toBe(versionTag(2));
      expect(await read(draft.id)).toEqual(response.body);
    });

    it('refuses a version larger than the database can compare, before it reaches a query', async () => {
      const draft = await create('oversized');

      const response = await api.http
        .patch(`${DRAFTS}/${draft.id}`)
        .set(IF_MATCH_HEADER, '"9999999999"')
        .send({ title: 'After' })
        .expect(400);

      expect(problemSchema.parse(response.body).code).toBe(PROBLEM_CODES.validationFailed);
      expect(await read(draft.id)).toEqual(draft);
    });

    it('answers 412 to a stale version and changes nothing', async () => {
      const draft = await create('contended', 'Original');
      const tag = versionTag(draft.version);
      await api.http
        .patch(`${DRAFTS}/${draft.id}`)
        .set(IF_MATCH_HEADER, tag)
        .send({ title: 'First edit' })
        .expect(200);

      // A second editor who read the same version.
      const response = await api.http
        .patch(`${DRAFTS}/${draft.id}`)
        .set(IF_MATCH_HEADER, tag)
        .send({ title: 'Second edit' })
        .expect(412);

      expect(codeOf(response.body)).toBe(PROBLEM_CODES.preconditionFailed);
      expect(response.headers['etag']).toBeUndefined();
      expect(await read(draft.id)).toMatchObject({ title: 'First edit', version: 2 });
    });

    it('answers 428 to an update or a delete without If-Match, and changes nothing', async () => {
      const draft = await create('unconditional');

      const update = await api.http
        .patch(`${DRAFTS}/${draft.id}`)
        .send({ title: 'Blind edit' })
        .expect(428);
      const remove = await api.http.delete(`${DRAFTS}/${draft.id}`).expect(428);

      expect(codeOf(update.body)).toBe(PROBLEM_CODES.preconditionRequired);
      expect(codeOf(remove.body)).toBe(PROBLEM_CODES.preconditionRequired);
      expect(await read(draft.id)).toEqual(draft);
    });

    it('answers 400 to a body the contract refuses, and 404 to an id nothing has', async () => {
      const draft = await create('strict');

      const invalid = await api.http
        .patch(`${DRAFTS}/${draft.id}`)
        .set(IF_MATCH_HEADER, versionTag(1))
        .send({ title: '' })
        .expect(400);
      const unknown = await api.http
        .patch(`${DRAFTS}/${UNKNOWN_ID}`)
        .set(IF_MATCH_HEADER, versionTag(1))
        .send({ title: 'Nobody' })
        .expect(404);

      expect(problemSchema.parse(invalid.body).errors).toMatchObject([
        { path: 'title', in: 'body' },
      ]);
      expect(codeOf(unknown.body)).toBe('sample_draft_not_found');
    });

    it('deletes with 204 when the version is current, and with 412 keeps the record', async () => {
      const draft = await create('removed');

      const stale = await api.http
        .delete(`${DRAFTS}/${draft.id}`)
        .set(IF_MATCH_HEADER, versionTag(7))
        .expect(412);
      expect(codeOf(stale.body)).toBe(PROBLEM_CODES.preconditionFailed);
      expect(await read(draft.id)).toEqual(draft);

      const response = await api.http
        .delete(`${DRAFTS}/${draft.id}`)
        .set(IF_MATCH_HEADER, versionTag(1))
        .expect(204);
      expect(response.text).toBe('');
      await api.http.get(`${DRAFTS}/${draft.id}`).expect(404);
      await api.http
        .delete(`${DRAFTS}/${draft.id}`)
        .set(IF_MATCH_HEADER, versionTag(1))
        .expect(404);
    });

    it('answers 304 to a read that names the current version in If-None-Match', async () => {
      const draft = await create('unchanged');

      const current = await api.http
        .get(`${DRAFTS}/${draft.id}`)
        .set('If-None-Match', versionTag(1))
        .expect(304);
      const older = await api.http
        .get(`${DRAFTS}/${draft.id}`)
        .set('If-None-Match', versionTag(7))
        .expect(200);

      expect(current.text).toBe('');
      expect(current.headers['etag']).toBe(versionTag(1));
      expect(older.body).toEqual(draft);
    });
  });

  describe('Action', () => {
    it('answers 200 with the resource, and hands the handler what follows the id', async () => {
      const draft = await create('published');

      const response = await api.http
        .post(`${DRAFTS}/${draft.id}/publish`)
        .set('X-Locale', 'ar')
        .expect(200);

      expect(response.body).toEqual({
        ...draft,
        status: 'published',
        publishedIn: 'ar',
        version: 2,
      });
      expect(response.headers['location']).toBeUndefined();
    });

    it('answers 409 when the state does not allow it, and 404 to an id nothing has', async () => {
      const draft = await create('published-twice');
      await api.http.post(`${DRAFTS}/${draft.id}/publish`).expect(200);

      const again = await api.http.post(`${DRAFTS}/${draft.id}/publish`).expect(409);
      const unknown = await api.http.post(`${DRAFTS}/${UNKNOWN_ID}/publish`).expect(404);

      expect(codeOf(again.body)).toBe('sample_draft_not_a_draft');
      expect(codeOf(unknown.body)).toBe('sample_draft_not_found');
    });

    it('takes a body, under a verb of several words', async () => {
      const draft = await create('sent-back');
      await api.http.post(`${DRAFTS}/${draft.id}/publish`).expect(200);

      const invalid = await api.http.post(`${DRAFTS}/${draft.id}/send-back`).send({}).expect(400);
      const response = await api.http
        .post(`${DRAFTS}/${draft.id}/send-back`)
        .send({ reason: 'Too short' })
        .expect(200);

      expect(problemSchema.parse(invalid.body).errors).toMatchObject([
        { path: 'reason', in: 'body' },
      ]);
      expect(response.body).toMatchObject({
        status: 'draft',
        sentBackFor: 'Too short',
        version: 3,
      });
    });
  });

  describe('a nested resource', () => {
    it('creates under its parent, at a Location that answers', async () => {
      const draft = await create('with-notes');
      const notes = `${DRAFTS}/${draft.id}/notes`;

      const response = await api.http
        .post(notes)
        .set(IDEMPOTENCY_KEY_HEADER, 'note-1')
        .send({ text: 'Check the title' })
        .expect(201);

      const note = response.body as { id: string; text: string };
      expect(note.text).toBe('Check the title');
      expect(response.headers['location']).toBe(`${notes}/${note.id}`);
      const found = await api.http.get(response.headers['location'] ?? '').expect(200);
      expect(found.body).toEqual(note);
    });

    it('hands the handler the Idempotency-Key, so a repeat answers with the first result', async () => {
      const draft = await create('with-one-note');
      const notes = `${DRAFTS}/${draft.id}/notes`;
      const send = (text: string) =>
        api.http.post(notes).set(IDEMPOTENCY_KEY_HEADER, 'same-attempt').send({ text });

      const first = await send('Written once').expect(201);
      const repeat = await send('Written twice').expect(201);
      const missing = await api.http.post(notes).send({ text: 'No key' }).expect(400);
      const listed = await api.http.get(notes).expect(200);

      expect(repeat.body).toEqual(first.body);
      expect(codeOf(missing.body)).toBe(PROBLEM_CODES.idempotencyKeyRequired);
      expect(listed.body).toEqual({ items: [first.body], total: 1, page: 1, pageSize: 20 });
    });

    it('edits and deletes under its parent, without a version', async () => {
      const draft = await create('with-edited-note');
      const notes = `${DRAFTS}/${draft.id}/notes`;
      const created = await api.http
        .post(notes)
        .set(IDEMPOTENCY_KEY_HEADER, 'note-to-edit')
        .send({ text: 'Before' })
        .expect(201);
      const note = created.body as { id: string; text: string };

      const edited = await api.http
        .patch(`${notes}/${note.id}`)
        .send({ text: 'After' })
        .expect(200);
      const elsewhere = await api.http
        .patch(`${DRAFTS}/${UNKNOWN_ID}/notes/${note.id}`)
        .send({ text: 'Under another draft' })
        .expect(404);
      const removed = await api.http.delete(`${notes}/${note.id}`).expect(204);

      expect(edited.body).toEqual({ id: note.id, text: 'After' });
      expect(edited.headers['etag']).toBeUndefined();
      expect(codeOf(elsewhere.body)).toBe('sample_note_not_found');
      expect(removed.text).toBe('');
      await api.http.get(`${notes}/${note.id}`).expect(404);
    });

    it('answers 400 to a parent id that is not one, naming it, and 404 to one nothing has', async () => {
      const malformed = await api.http.get(`${DRAFTS}/42/notes`).expect(400);
      const unknown = await api.http.get(`${DRAFTS}/${UNKNOWN_ID}/notes`).expect(404);
      const unknownNote = await api.http
        .get(`${DRAFTS}/${UNKNOWN_ID}/notes/${UNKNOWN_ID}`)
        .expect(404);

      expect(problemSchema.parse(malformed.body).errors).toEqual([
        { path: 'sampleDraftId', in: 'path', code: PROBLEM_CODES.invalidId },
      ]);
      expect(codeOf(unknown.body)).toBe('sample_draft_not_found');
      expect(codeOf(unknownNote.body)).toBe('sample_note_not_found');
    });
  });

  describe('next to routes with a literal path', () => {
    it('leaves a literal path to the route declared after its Read', async () => {
      const literal = await api.http.get('/api/v1/samples/wide').expect(200);
      const id = await api.http.get('/api/v1/samples/not-a-route').expect(400);

      expect(literal.body).toEqual({ key: 'wide', value: 'row' });
      expect(codeOf(id.body)).toBe(PROBLEM_CODES.invalidId);
    });

    it('reads by a slug that is also the name of a nested resource', async () => {
      // Both `by-slug/:slug` and `:sampleDraftId/notes` match this path.
      await api.http.get(`${DRAFTS}/by-slug/notes`).expect(404);
      const draft = await create('notes');

      const response = await api.http.get(`${DRAFTS}/by-slug/notes`).expect(200);

      expect(response.body).toEqual(draft);
    });
  });

  describe('an unversioned resource', () => {
    it('reads without an ETag and deletes without If-Match', async () => {
      const id = '0199c0de-0000-7000-8000-000000000001';

      const found = await api.http.get(`/api/v1/samples/${id}`).expect(200);
      const removed = await api.http.delete(`/api/v1/samples/${id}`).expect(204);

      expect(found.headers['etag']).toBeUndefined();
      expect(removed.text).toBe('');
    });
  });
});

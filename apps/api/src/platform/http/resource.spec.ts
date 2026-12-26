import { listQuerySchema, type Page } from '@el-marchi/contracts';
import { Get, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { describe, expect, it } from 'vitest';
import * as z from 'zod';
import { Operation, routeContractOf, type RouteContract } from './contract.js';
import { Versioned } from './preconditions.js';
import { resource } from './resource.js';
import { Creates, Returns } from './response.js';
import { IdParam } from './validation.js';

const thingSchema = z
  .object({ id: z.uuid(), name: z.string(), version: z.int() })
  .meta({ id: 'SpecThing' });
type Thing = z.infer<typeof thingSchema>;

const thingSummarySchema = z.object({ id: z.uuid(), name: z.string() }).meta({ id: 'SpecSummary' });
const createThingSchema = z.object({ name: z.string() }).meta({ id: 'SpecCreateThing' });
type CreateThing = z.infer<typeof createThingSchema>;
const listThingsQuerySchema = listQuerySchema(['name']);
type ListThingsQuery = z.infer<typeof listThingsQuerySchema>;

/** A resource nobody edits together: its contract has no version. */
const partSchema = z.object({ id: z.uuid(), label: z.string() }).meta({ id: 'SpecPart' });
type Part = z.infer<typeof partSchema>;

const things = resource({ name: 'Thing', plural: 'things', schema: thingSchema });
const parts = resource({ name: 'ThingPart', plural: 'parts', schema: partSchema, within: things });

const THING: Thing = { id: '0199c0de-0000-7000-8000-000000000001', name: 'lamp', version: 1 };
const PART: Part = { id: '0199c0de-0000-7000-8000-000000000002', label: 'shade' };

/** A controller, as the class that declares its handlers. */
type ControllerClass<Controller> = abstract new (...parameters: never[]) => Controller;

/** What the decorators wrote on one handler of a controller. */
function contractOf<Controller>(
  controller: ControllerClass<Controller>,
  method: keyof Controller & string,
): RouteContract {
  return routeContractOf(handlerOf(controller, method));
}

function handlerOf<Controller>(
  controller: ControllerClass<Controller>,
  method: keyof Controller & string,
): object {
  const handler = (controller.prototype as Record<string, object | undefined>)[method];
  if (handler === undefined) throw new Error(`${controller.name} has no ${method}.`);
  return handler;
}

/** What a row made of a handler: where it answers and what it declares. */
function routeOf<Controller>(
  controller: ControllerClass<Controller>,
  method: keyof Controller & string,
) {
  const handler = handlerOf(controller, method);
  const contract = routeContractOf(handler);
  return {
    method: RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod],
    path: Reflect.getMetadata(PATH_METADATA, handler) as string,
    operationId: contract.operationId,
    summary: contract.summary,
    status: contract.response?.status,
    problems: [...contract.problems].sort((a, b) => a - b),
    parameters: contract.parameters.map((parameter) => `${parameter.in}:${parameter.name}`),
  };
}

describe('resource()', () => {
  it('gives the path of the collection, for the controller', () => {
    expect(things.path).toBe('things');
    expect(parts.path).toBe('things/:thingId/parts');
  });

  it('makes each row the route of the resource template', () => {
    class ThingsController {
      @things.List({ query: listThingsQuerySchema, item: thingSummarySchema })
      list(query: ListThingsQuery): Page<Thing> {
        return { items: [THING], total: 1, page: query.page, pageSize: query.pageSize };
      }

      @things.Create({ body: createThingSchema, idempotent: true })
      create(body: CreateThing, _key: string): Thing {
        return { ...THING, name: body.name };
      }

      @things.Read({ versioned: true })
      read(id: string): Thing {
        return { ...THING, id };
      }

      @things.ReadBySlug()
      readBySlug(_slug: string): Thing {
        return THING;
      }

      @things.Update({ body: createThingSchema, versioned: true })
      update(id: string, body: CreateThing, version: number): Thing {
        return { id, name: body.name, version: version + 1 };
      }

      @things.Delete({ versioned: true })
      remove(_id: string, _version: number): void {
        // Nothing to answer.
      }

      @things.Action('reset-name', { body: createThingSchema, idempotent: true })
      resetName(id: string, _body: CreateThing, _key: string): Thing {
        return { ...THING, id };
      }

      @things.Action('publish')
      publish(id: string): Thing {
        return { ...THING, id };
      }
    }

    expect(routeOf(ThingsController, 'list')).toEqual({
      method: 'GET',
      path: '/',
      operationId: 'listThings',
      summary: 'List things',
      status: 200,
      problems: [400],
      parameters: [],
    });
    expect(routeOf(ThingsController, 'create')).toEqual({
      method: 'POST',
      path: '/',
      operationId: 'createThing',
      summary: 'Create thing',
      status: 201,
      problems: [400, 409],
      parameters: ['header:Idempotency-Key'],
    });
    expect(routeOf(ThingsController, 'read')).toEqual({
      method: 'GET',
      path: ':id',
      operationId: 'getThing',
      summary: 'Get thing',
      status: 200,
      problems: [400, 404],
      parameters: ['path:id'],
    });
    expect(routeOf(ThingsController, 'readBySlug')).toEqual({
      method: 'GET',
      path: 'by-slug/:slug',
      operationId: 'getThingBySlug',
      summary: 'Get thing by slug',
      status: 200,
      problems: [400, 404],
      parameters: ['path:slug'],
    });
    expect(routeOf(ThingsController, 'update')).toEqual({
      method: 'PATCH',
      path: ':id',
      operationId: 'updateThing',
      summary: 'Update thing',
      status: 200,
      problems: [400, 404, 409, 412, 428],
      parameters: ['path:id', 'header:If-Match'],
    });
    expect(routeOf(ThingsController, 'remove')).toEqual({
      method: 'DELETE',
      path: ':id',
      operationId: 'deleteThing',
      summary: 'Delete thing',
      status: 204,
      problems: [400, 404, 409, 412, 428],
      parameters: ['path:id', 'header:If-Match'],
    });
    expect(routeOf(ThingsController, 'resetName')).toEqual({
      method: 'POST',
      path: ':id/reset-name',
      operationId: 'resetNameThing',
      summary: 'Reset name thing',
      status: 200,
      problems: [400, 404, 409],
      parameters: ['path:id', 'header:Idempotency-Key'],
    });
    expect(routeOf(ThingsController, 'publish')).toMatchObject({
      path: ':id/publish',
      operationId: 'publishThing',
      summary: 'Publish thing',
    });
  });

  it('declares what a row was told about its contracts and its version', () => {
    class ThingsController {
      @things.List({ query: listThingsQuerySchema })
      list(query: ListThingsQuery): Page<Thing> {
        return { items: [], total: 0, page: query.page, pageSize: query.pageSize };
      }

      @things.Read({ versioned: true })
      read(id: string): Thing {
        return { ...THING, id };
      }

      @things.Read({ operationId: 'getThingAgain', summary: 'Read a thing, plainly' })
      plain(id: string): Thing {
        return { ...THING, id };
      }

      @things.Create({ body: createThingSchema })
      create(body: CreateThing): Thing {
        return { ...THING, name: body.name };
      }
    }

    expect(contractOf(ThingsController, 'list').query).toBe(listThingsQuerySchema);
    // Without a lighter item, the page is of the resource itself.
    expect(
      z.globalRegistry.get(contractOf(ThingsController, 'list').response?.schema ?? z.never()),
    ).toEqual({ id: 'SpecThingPage' });
    expect(contractOf(ThingsController, 'read')).toMatchObject({ versioned: true });
    expect(contractOf(ThingsController, 'plain')).toMatchObject({
      operationId: 'getThingAgain',
      summary: 'Read a thing, plainly',
    });
    expect(contractOf(ThingsController, 'plain').versioned).toBeUndefined();
    expect(contractOf(ThingsController, 'create')).toMatchObject({
      body: createThingSchema,
      response: { status: 201, schema: thingSchema, location: true },
    });
  });

  it('hands a nested resource the id of its parent first, and lets it answer 404 everywhere', () => {
    class PartsController {
      @parts.List({ query: listThingsQuerySchema })
      list(_thingId: string, query: ListThingsQuery): Page<Part> {
        return { items: [PART], total: 1, page: query.page, pageSize: query.pageSize };
      }

      @parts.Delete()
      remove(_thingId: string, _id: string): void {
        // Nothing to answer.
      }
    }

    expect(routeOf(PartsController, 'list')).toMatchObject({
      operationId: 'listThingParts',
      summary: 'List thing parts',
      problems: [400, 404],
      parameters: ['path:thingId'],
    });
    expect(routeOf(PartsController, 'remove')).toMatchObject({
      operationId: 'deleteThingPart',
      summary: 'Delete thing part',
      parameters: ['path:thingId', 'path:id'],
    });
    expect(contractOf(PartsController, 'list').parameters[0]?.description).toBe(
      'The id of the thing.',
    );
  });

  it('lets a handler take what else it needs after the parameters of its row', () => {
    class ThingsController {
      @things.Read()
      read(id: string, @IdParam('other') _other: string): Thing {
        return { ...THING, id };
      }
    }

    expect(routeOf(ThingsController, 'read').parameters).toEqual(['path:other', 'path:id']);
  });

  describe('refuses, when it is called,', () => {
    it('a second level of nesting', () => {
      expect(() =>
        resource({ name: 'Screw', plural: 'screws', schema: partSchema, within: parts }),
      ).toThrow(/Screw cannot be within ThingPart.*one level at most/);
    });

    it.each([
      ['a name that is not PascalCase', { name: 'thing_part', plural: 'parts' }, /PascalCase/],
      ['a plural that is not kebab-case', { name: 'Part', plural: 'thingParts' }, /kebab-case/],
    ])('%s', (_name, names, message) => {
      expect(() => resource({ ...names, schema: partSchema })).toThrow(message);
    });

    it('an action that is not a verb in kebab-case', () => {
      expect(() => things.Action('resetName')).toThrow(/kebab-case.*"resetName"/);
    });

    it('a version on a resource whose contract has none', () => {
      const plain = resource({ name: 'Part', plural: 'parts', schema: partSchema });

      // @ts-expect-error The option does not exist on a resource without a version.
      expect(() => plain.Read({ versioned: true })).toThrow(/Part\.Read cannot be versioned/);
      // @ts-expect-error The same for an edit.
      expect(() => plain.Update({ body: createThingSchema, versioned: true })).toThrow(
        /Part\.Update cannot be versioned/,
      );
      // @ts-expect-error And for a delete.
      expect(() => plain.Delete({ versioned: true })).toThrow(/Part\.Delete cannot be versioned/);
    });

    it('a decorator on a parameter the row gives', () => {
      expect(() => {
        class ThingsController {
          @things.Update({ body: createThingSchema })
          update(id: string, @IdParam('other') _other: CreateThing): Thing {
            return { ...THING, id };
          }
        }
        return ThingsController;
      }).toThrow(/ThingsController\.update: its first 2 parameters are given.*Parameter 2 has/);
    });

    it('a parameter that nothing would fill', () => {
      expect(() => {
        class ThingsController {
          // The version only arrives when the row is versioned.
          @things.Update({ body: createThingSchema })
          update(id: string, _body: CreateThing, version: number): Thing {
            return { ...THING, id, version };
          }
        }
        return ThingsController;
      }).toThrow(
        /ThingsController\.update: .*gives it 2 parameters\. Parameter 3 has no decorator/,
      );
    });
  });
});

// The cases below are checked when this file is compiled, not when it runs:
// each `@ts-expect-error` stands on a decorator the compiler must refuse, and
// would itself be an error if the decorator were accepted. The assertions only
// say which route each case is about.
describe('the compiler refuses', () => {
  it('a handler that returns less than the contract of its row', () => {
    class ThingsController {
      // @ts-expect-error The contract also asks for a name and a version.
      @things.Read()
      read(id: string) {
        return { id };
      }
    }

    expect(routeOf(ThingsController, 'read').operationId).toBe('getThing');
  });

  it('a handler that returns a field of another type', () => {
    class ThingsController {
      // @ts-expect-error The name is text.
      @things.Action('publish')
      publish(id: string) {
        return { id, name: 42, version: 1 };
      }
    }

    expect(routeOf(ThingsController, 'publish').operationId).toBe('publishThing');
  });

  it('a handler that does not return a page of the items it declared', () => {
    class ThingsController {
      // @ts-expect-error A page of summaries, not one thing.
      @things.List({ query: listThingsQuerySchema, item: thingSummarySchema })
      list(_query: ListThingsQuery): Thing {
        return THING;
      }
    }

    expect(routeOf(ThingsController, 'list').operationId).toBe('listThings');
  });

  it('a handler that takes a body of another type than the contract parses', () => {
    class ThingsController {
      // @ts-expect-error The contract parses a name that is text.
      @things.Create({ body: createThingSchema })
      create(body: { name: number }): Thing {
        return { ...THING, version: body.name };
      }
    }

    expect(routeOf(ThingsController, 'create').operationId).toBe('createThing');
  });

  it('a handler that takes the parameters of its row in another order', () => {
    class ThingsController {
      // @ts-expect-error The id comes first, then the body, then the version.
      @things.Update({ body: createThingSchema, versioned: true })
      update(body: CreateThing, id: string, version: number): Thing {
        return { id, name: body.name, version };
      }
    }

    expect(routeOf(ThingsController, 'update').operationId).toBe('updateThing');
  });

  it('a handler of a nested resource that does not take the id of the parent first', () => {
    class PartsController {
      // @ts-expect-error The id of the thing comes before the query.
      @parts.List({ query: listThingsQuerySchema })
      list(query: ListThingsQuery): Page<Part> {
        return { items: [PART], total: 1, page: query.page, pageSize: query.pageSize };
      }
    }

    expect(routeOf(PartsController, 'list').operationId).toBe('listThingParts');
  });

  it('a hand-written route that returns less than it declares', () => {
    class ThingsController {
      @Get('newest')
      @Operation('getNewestThing', 'The thing made last')
      // @ts-expect-error The contract also asks for a version.
      @Returns(thingSchema)
      newest() {
        return { id: THING.id, name: THING.name };
      }

      @Get('first')
      @Operation('getFirstThing', 'The thing made first')
      // @ts-expect-error What is created has an id.
      @Creates(thingSchema)
      first() {
        return { name: THING.name, version: 1 };
      }

      @Get('plain')
      @Operation('getPlainPart', 'A part, which has no version')
      @Returns(partSchema)
      // @ts-expect-error Only what has a version can send it.
      @Versioned()
      plain(): Part {
        return PART;
      }
    }

    expect(routeOf(ThingsController, 'newest').operationId).toBe('getNewestThing');
    expect(routeOf(ThingsController, 'first').operationId).toBe('getFirstThing');
    expect(routeOf(ThingsController, 'plain').operationId).toBe('getPlainPart');
  });

  it('but accepts a handler that is async, returns more, and takes parameters of its own', () => {
    class ThingsController {
      @things.Read()
      async read(id: string, @IdParam('other') other: string) {
        return Promise.resolve({ ...THING, id, other, passwordHash: 'never sent' });
      }
    }

    expect(routeOf(ThingsController, 'read').operationId).toBe('getThing');
  });
});

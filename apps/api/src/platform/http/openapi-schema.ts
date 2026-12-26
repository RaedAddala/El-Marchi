import { isDeepStrictEqual } from 'node:util';
import * as z from 'zod';

/** A JSON Schema (draft 2020-12), which is what OpenAPI 3.1 uses as it is. */
export type JsonSchema = z.core.JSONSchema.JSONSchema;

/** Whether a contract is described as what a client sends or as what it receives. */
export type Direction = 'input' | 'output';

const LOCAL_REFERENCE = '#/$defs/';
const COMPONENT_REFERENCE = '#/components/schemas/';

/** Points every reference to a named contract at the place the document keeps them. */
function relink<Value>(value: Value): Value {
  if (Array.isArray(value)) return value.map(relink) as Value;
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, member]) => [
      key,
      key === '$ref' && typeof member === 'string' && member.startsWith(LOCAL_REFERENCE)
        ? COMPONENT_REFERENCE + member.slice(LOCAL_REFERENCE.length)
        : relink(member),
    ]),
  ) as Value;
}

/**
 * Describes contracts as JSON Schema and collects the named ones on the way.
 * A contract with a name (`.meta({ id: 'Product' })`) is written once, under
 * `components.schemas`, and everything that uses it refers to it.
 */
export class SchemaComponents {
  private readonly schemas = new Map<string, JsonSchema>();

  /**
   * Describes a contract. `input` is what a client sends (a field with a
   * default is optional), `output` what it receives. A type JSON Schema
   * cannot express, such as a date object or a transformation, is an error.
   */
  describe(schema: z.ZodType, direction: Direction): JsonSchema {
    const {
      $schema: _dialect,
      $defs: named = {},
      ...described
    } = z.toJSONSchema(schema, {
      target: 'draft-2020-12',
      io: direction,
      override: ({ zodSchema, jsonSchema }) => {
        // A client ignores the fields it does not know, so that adding one is
        // never a breaking change: a response does not forbid them.
        if (direction === 'output' && jsonSchema.additionalProperties === false) {
          delete jsonSchema.additionalProperties;
        }
        // `format` already says what the text is. The expression Zod checks it
        // with is long and changes between its releases.
        if ('format' in zodSchema._zod.def && jsonSchema.format !== undefined) {
          delete jsonSchema.pattern;
        }
      },
    });

    for (const [name, definition] of Object.entries(named)) this.add(name, relink(definition));
    return relink(described);
  }

  /** The collected contracts by name, sorted so the order is the same on every machine. */
  all(): Record<string, JsonSchema> {
    return Object.fromEntries([...this.schemas].sort(([a], [b]) => (a < b ? -1 : 1)));
  }

  private add(name: string, schema: JsonSchema): void {
    const known = this.schemas.get(name);
    if (known !== undefined && !isDeepStrictEqual(known, schema)) {
      throw new Error(
        `Two different contracts are named "${name}". Either two contracts share the name, ` +
          'or one contract is used both in a request and in a response and reads differently ' +
          'in each (a field with a default, for example): give the request its own contract.',
      );
    }
    this.schemas.set(name, schema);
  }
}

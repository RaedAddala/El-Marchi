import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { describeApi } from '../src/platform/http/api-description.js';
import { startTestApp, type TestApp } from './support/app.js';
import { SAMPLE_CONTROLLERS } from './support/samples.js';

// The rules of `redocly.yaml` are checked the way `pnpm openapi:check` applies
// them: by the linter itself, with that file. A rule that stopped reporting,
// because it was renamed or its options changed, fails here.

const run = promisify(execFile);
const LINTER = fileURLToPath(new URL('../node_modules/.bin/redocly', import.meta.url));
const RULES = fileURLToPath(new URL('../redocly.yaml', import.meta.url));

const DRAFTS = '/api/v1/sample-drafts';

type Part = Record<string, unknown>;

/** The object at a path of keys in a description, to be changed in place. */
function at(document: unknown, ...keys: string[]): Part {
  let part = document;
  for (const key of keys) {
    part = (part as Part)[key];
    if (typeof part !== 'object' || part === null) {
      throw new Error(`The description has no ${keys.join(' > ')}.`);
    }
  }
  return part as Part;
}

/** Replaces the entries of an object, keeping the object: their names, or their order. */
function rewrite(part: Part, change: (entries: [string, unknown][]) => [string, unknown][]): void {
  const entries = change(Object.entries(part));
  for (const key of Object.keys(part)) Reflect.deleteProperty(part, key);
  Object.assign(part, Object.fromEntries(entries));
}

function rename(part: Part, from: string, to: string): void {
  rewrite(part, (entries) => entries.map(([key, value]) => [key === from ? to : key, value]));
}

interface Finding {
  readonly rule: string;
  readonly at: string;
}

/** One way to break a description: what it shows, the rule that must report it, and the change. */
type Breakage = readonly [name: string, rule: string, change: (document: unknown) => void];

/** The naming rules of our own, written as assertions in `redocly.yaml`. */
const OWN_RULES: readonly Breakage[] = [
  [
    'an operation id that is not camelCase',
    'rule/operation-id-camel-case',
    (document) => {
      at(document, 'paths', '/api/v1/health', 'get')['operationId'] = 'Get_Health';
    },
  ],
  [
    'a field that is not camelCase',
    'rule/property-camel-case',
    (document) => {
      at(document, 'components', 'schemas', 'Sample', 'properties')['last_checked'] = {
        type: 'string',
      };
    },
  ],
  [
    'a contract whose name is not PascalCase',
    'rule/schema-pascal-case',
    (document) => {
      at(document, 'components', 'schemas')['bad_name'] = { type: 'object' };
    },
  ],
  [
    'an enum value that is not lower snake case',
    'rule/enum-lower-snake-case',
    (document) => {
      at(document, 'components', 'schemas', 'SampleDraft', 'properties', 'status')['enum'] = [
        'draft',
        'NotPublished',
      ];
    },
  ],
  [
    'a PUT',
    'rule/no-put',
    (document) => {
      const samples = at(document, 'paths', '/api/v1/samples');
      samples['put'] = { ...at(samples, 'post'), operationId: 'replaceSample' };
    },
  ],
];

/** Rules of the linter that are switched on by name, some with values of ours. */
const NAMED_RULES: readonly Breakage[] = [
  [
    'the methods of a path in another order',
    'path-http-verbs-order',
    (document) => {
      rewrite(at(document, 'paths', `${DRAFTS}/{id}`), (methods) => methods.toReversed());
    },
  ],
  [
    'a request body that is not JSON',
    'request-mime-type',
    (document) => {
      const body = at(document, 'paths', DRAFTS, 'post', 'requestBody', 'content');
      rename(body, 'application/json', 'application/xml');
    },
  ],
  [
    'a response that is neither JSON nor a problem',
    'response-mime-type',
    (document) => {
      const created = at(document, 'paths', DRAFTS, 'post', 'responses', '201', 'content');
      rename(created, 'application/json', 'text/plain');
    },
  ],
  [
    'an error that is not a problem',
    'operation-4xx-problem-details-rfc7807',
    (document) => {
      const notFound = at(document, 'components', 'responses', 'NotFound', 'content');
      rename(notFound, 'application/problem+json', 'application/json');
    },
  ],
  [
    'a parameter that does not say what it is for',
    'parameter-description',
    (document) => {
      const [id] = at(document, 'paths', `${DRAFTS}/{id}`, 'get')['parameters'] as Part[];
      Reflect.deleteProperty(id ?? {}, 'description');
    },
  ],
  [
    'a route under two tags',
    'operation-singular-tag',
    (document) => {
      at(document, 'paths', DRAFTS, 'get')['tags'] = ['Samples', 'Platform'];
    },
  ],
  [
    'a route under a tag nobody declared',
    'operation-tag-defined',
    (document) => {
      at(document, 'paths', DRAFTS, 'get')['tags'] = ['Nowhere'];
    },
  ],
  [
    'tags out of alphabetical order',
    'tags-alphabetical',
    (document) => {
      (at(document)['tags'] as unknown[]).reverse();
    },
  ],
  [
    'two contracts whose names differ only in case',
    'component-name-unique',
    (document) => {
      const schemas = at(document, 'components', 'schemas');
      schemas['Sampledraft'] = schemas['SampleDraft'];
      const wide = at(document, 'paths', '/api/v1/samples/wide', 'get', 'responses', '200');
      at(wide, 'content', 'application/json')['schema'] = {
        $ref: '#/components/schemas/Sampledraft',
      };
    },
  ],
  [
    'a list in the query that does not say how it is written',
    'array-parameter-serialization',
    (document) => {
      (at(document, 'paths', DRAFTS, 'get')['parameters'] as unknown[]).push({
        name: 'ids',
        in: 'query',
        required: false,
        description: 'Several ids.',
        schema: { type: 'array', items: { type: 'string' } },
      });
    },
  ],
  [
    'a reference where the specification allows none',
    'spec-strict-refs',
    (document) => {
      at(document, 'info')['license'] = { $ref: '#/components/schemas/Sample' };
    },
  ],
  [
    'a path that is not kebab-case',
    'paths-kebab-case',
    (document) => {
      rename(at(document, 'paths'), '/api/v1/samples/wide', '/api/v1/samples/wideOnes');
    },
  ],
  [
    'a path with the method in it',
    'no-http-verbs-in-paths',
    (document) => {
      rename(at(document, 'paths'), '/api/v1/samples/wide', '/api/v1/samples/get-wide');
    },
  ],
];

describe('the rules the API description is linted with', () => {
  let api: TestApp;
  let folder: string;
  /** The description of the real API and the sample routes, as text: each test changes a copy. */
  let description: string;

  /** Lints a description with the rules of the repository and returns what was reported. */
  const lint = async (document: unknown): Promise<Finding[]> => {
    const file = join(folder, `${randomUUID()}.json`);
    await writeFile(file, JSON.stringify(document));
    const linted = await run(LINTER, [
      'lint',
      '--format=json',
      '--max-problems=1000',
      '--lint-config=error',
      `--config=${RULES}`,
      file,
    ]).catch((failure: unknown) => {
      // The linter exits with 1 when it reports an error, with its findings where they always are.
      const { stdout } = failure as { stdout?: unknown };
      if (typeof stdout !== 'string' || stdout === '') throw failure;
      return { stdout };
    });
    const { problems } = JSON.parse(linted.stdout) as {
      problems: { ruleId: string; location: { pointer?: string }[] }[];
    };
    return problems.map((problem) => ({
      rule: problem.ruleId,
      at: problem.location[0]?.pointer ?? '',
    }));
  };

  const broken = (change: (document: unknown) => void): unknown => {
    const document: unknown = JSON.parse(description);
    change(document);
    return document;
  };

  beforeAll(async () => {
    api = await startTestApp({ controllers: SAMPLE_CONTROLLERS });
    description = JSON.stringify(describeApi(api.app));
    folder = await mkdtemp(join(tmpdir(), 'el-marchi-api-lint-'));
  });

  afterAll(async () => {
    await rm(folder, { recursive: true, force: true });
    await api.close();
  });

  it('accept the description of a resource declared with resource(), and of the routes around it', async () => {
    expect(await lint(JSON.parse(description))).toEqual([]);
  });

  it.each(OWN_RULES)('report %s, as %s', async (_name, rule, change) => {
    const findings = await lint(broken(change));

    expect(findings.map((finding) => finding.rule)).toContain(rule);
  });

  it.each(NAMED_RULES)('report %s, as %s', async (_name, rule, change) => {
    const findings = await lint(broken(change));

    expect(findings.map((finding) => finding.rule)).toContain(rule);
  });
});

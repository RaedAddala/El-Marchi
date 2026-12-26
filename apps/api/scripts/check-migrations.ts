// Fails when the tables declared in `src/**/*.schema.ts` differ from what the
// migrations in `drizzle/` build. It asks drizzle-kit which migration it would
// write and writes nothing; no database is needed.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const drizzleKit = fileURLToPath(new URL('../node_modules/drizzle-kit/bin.js', import.meta.url));

const run = spawnSync(
  process.execPath,
  [drizzleKit, 'generate', '--explain', '--output', 'json', '--config', 'drizzle.config.ts'],
  { cwd: projectRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
);

interface Answer {
  status?: string;
  statements?: unknown[];
  unresolved?: unknown[];
}

let answer: Answer | undefined;
try {
  // The answer is the last line: one JSON object.
  answer = JSON.parse(run.stdout.trim().split('\n').at(-1) ?? '') as Answer;
} catch {
  answer = undefined;
}

if (answer?.status === 'no_changes') {
  console.info('The migrations match the schema.');
  process.exit(0);
}

if (answer?.status === 'ok' || answer?.status === 'missing_hints') {
  const pending = answer.statements ?? answer.unresolved ?? [];
  console.error(
    [
      'The schema changed without a migration.',
      `drizzle-kit would write ${pending.length} change(s):`,
      ...pending.map((change) => `  ${JSON.stringify(change)}`),
      'Run `pnpm db:generate --name=<what_changed>` and commit the new folder in apps/api/drizzle.',
    ].join('\n'),
  );
  process.exit(1);
}

console.error('Could not compare the schema with the migrations.');
console.error(run.stdout || run.stderr || run.error);
process.exit(1);

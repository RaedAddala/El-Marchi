// Fails when `openapi.json` in the working tree would break a client written
// against the description on a git ref: a removed route or field, a changed
// type, a request field that became required. Additions pass.
//
//   node scripts/openapi-breaking.ts [--against=<git ref>]    default: HEAD
//
// The comparison is done by oasdiff, run once from its container image; the
// tag comes from `infra/compose.yaml`, where Renovate keeps it current.
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPOSITORY_PATH = 'apps/api/openapi.json';

/**
 * Changes oasdiff reports as harmless that the versioning rules of this API
 * count as breaking: a field or a header that is no longer sent, even an
 * optional one, and an operation id, which generated clients call by name.
 */
const ALSO_BREAKING = [
  'response-optional-property-removed',
  'optional-response-header-removed',
  'api-operation-id-removed',
];
const repositoryRoot = fileURLToPath(new URL('../../..', import.meta.url));

const against =
  process.argv.find((argument) => argument.startsWith('--against='))?.slice('--against='.length) ??
  'HEAD';

function git(...args: string[]) {
  // eslint-disable-next-line sonarjs/no-os-command-from-path -- a developer's tool: it runs the git the developer has
  return spawnSync('git', args, { cwd: repositoryRoot, encoding: 'utf8' });
}

if (git('rev-parse', '--verify', '--quiet', `${against}^{commit}`).status !== 0) {
  console.error(`"${against}" is not a commit this clone knows.`);
  process.exit(1);
}

const base = git('show', `${against}:${REPOSITORY_PATH}`);
if (base.status !== 0) {
  console.info(`${against} has no ${REPOSITORY_PATH}: there is nothing to break yet.`);
  process.exit(0);
}

const compose = readFileSync(join(repositoryRoot, 'infra/compose.yaml'), 'utf8');
const image = /^[ \t]*image:[ \t]*(tufin\/oasdiff:\S+)[ \t]*$/m.exec(compose)?.[1];
if (!image) {
  console.error('infra/compose.yaml no longer states the oasdiff image.');
  process.exit(1);
}

const folder = mkdtempSync(join(tmpdir(), 'openapi-breaking-'));
let status: number;
try {
  // Readable by whichever user the container runs as.
  chmodSync(folder, 0o755);
  writeFileSync(join(folder, 'base.json'), base.stdout);
  copyFileSync(join(repositoryRoot, REPOSITORY_PATH), join(folder, 'revision.json'));
  writeFileSync(join(folder, 'levels.txt'), ALSO_BREAKING.map((id) => `${id} err\n`).join(''));

  const run = spawnSync(
    // eslint-disable-next-line sonarjs/no-os-command-from-path -- a developer's tool: it runs the docker the developer has
    'docker',
    [
      'run',
      '--rm',
      '--volume',
      `${folder}:/specs:ro`,
      image,
      'breaking',
      '/specs/base.json',
      '/specs/revision.json',
      '--severity-levels',
      '/specs/levels.txt',
      // Also what oasdiff cannot prove harmless, such as a new value of an enum in a response.
      '--fail-on',
      'WARN',
    ],
    { stdio: 'inherit' },
  );
  if (run.error) {
    console.error(`Could not run Docker: ${run.error.message}`);
  }
  status = run.status ?? 1;
} finally {
  rmSync(folder, { recursive: true, force: true });
}

if (status === 0) {
  console.info(`The API description breaks nothing that ${against} promised.`);
} else {
  console.error(
    [
      `The API description breaks clients of the one on ${against}.`,
      'Keep the old behaviour, or ship the change as a new version of the route (`@Version`).',
    ].join('\n'),
  );
}
process.exit(status);

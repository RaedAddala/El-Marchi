# El-Marchi

An open-source marketplace where several sellers offer their products in one shop. It is built to be copied: currency, country, languages and payment providers are configuration, so a fork can serve another market without changing code.

**Status:** the project is being rebuilt from scratch. What exists today is the foundation: the workspace and its tooling, a server-rendered web app with a placeholder page, and the API's platform, which is everything a feature needs (configuration, database and migrations, validation, error format, logging, health, rate limiting, API documentation) with no feature yet. Features arrive phase by phase.

## What is in the repository

| Path             | What it is                                                              |
| ---------------- | ----------------------------------------------------------------------- |
| `apps/api`       | HTTP API (NestJS on Express, ESM), served under `/api/v1`               |
| `apps/web`       | Web app (Angular, server-rendered, zoneless)                            |
| `apps/web-e2e`   | End-to-end tests (Playwright)                                           |
| `libs/contracts` | Zod schemas and types shared by the API and the web app                 |
| `libs/i18n`      | Locale registry and translation catalogues (Arabic, French, English)    |
| `tools/`         | The repository's own lint rules, and the test of its lint configuration |
| `infra/`         | Docker Compose file for the services development needs (PostgreSQL)     |

## Requirements

- Node.js 26 (`.nvmrc`)
- pnpm 12
- Docker with Compose, for the development database and for the API's tests, which start a PostgreSQL of their own

## Getting started

```sh
pnpm install
cp .env.example .env    # then set POSTGRES_PASSWORD in .env to any value
pnpm dev
```

`pnpm dev` starts the database, applies the migrations, and runs the API on port 3000 and the web app on port 4200. Open <http://localhost:4200>: the page is rendered on the server and shows the API's health status. The web server forwards `/api` and `/media` to the API, so the browser only ever talks to one origin.

While developing, the API documents itself at <http://localhost:3000/api/docs>. The page does not exist in production.

## Commands

| Command                      | What it does                                                                                                                             |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                   | Database, migrations, API and web app together, reloading on change                                                                      |
| `pnpm check`                 | What CI checks on every push, except the browser tests: format, lint, typecheck, tests, build, migrations and API description up to date |
| `pnpm e2e`                   | End-to-end tests; starts the database, and the API and web app if they are not running                                                   |
| `pnpm format`                | Format every file with Prettier                                                                                                          |
| `pnpm db:up`                 | Start the database and wait until it is healthy                                                                                          |
| `pnpm db:down`               | Stop the database, keeping its data                                                                                                      |
| `pnpm db:reset`              | Delete the database's data and start it empty                                                                                            |
| `pnpm db:migrate`            | Apply the migrations the database has not run yet                                                                                        |
| `pnpm db:generate --name=x`  | Write a migration for what changed in the `*.schema.ts` files                                                                            |
| `pnpm db:check`              | Fail if the schema files changed without a migration                                                                                     |
| `pnpm db:studio`             | Browse the database with Drizzle Studio                                                                                                  |
| `pnpm openapi:generate`      | Write the API description, `apps/api/openapi.json`, from what the routes declare                                                         |
| `pnpm openapi:check`         | Fail if that file is out of date, and lint it                                                                                            |
| `pnpm openapi:breaking`      | Fail if the description breaks clients of the last commit, or of `--against=<git ref>`                                                   |
| `pnpm nx <target> <project>` | One task for one project, for example `pnpm nx test api`                                                                                 |

Tasks run through [Nx](https://nx.dev), which builds what a task depends on first and caches results.

## Configuration

Every environment variable is listed and explained in [`.env.example`](.env.example). The store's name, currency, country and languages are there, not in the code. The API checks all of them when it starts and refuses to run with a message that names each variable that is missing or wrong. Secrets have no default value.

`NODE_ENV` is the one variable that is not in `.env`: `pnpm dev` sets it to `development`, and a deployment sets `production`.

## Database

Each API module keeps its tables in a `*.schema.ts` file next to its code. After changing one, run `pnpm db:generate --name=what_changed` and commit the new folder under `apps/api/drizzle`; `pnpm check` fails if you forget. Migrations are applied by `pnpm db:migrate` (which `pnpm dev` runs for you), or in a deployment by `node dist/migrate.js` before the new version starts.

## API description

`apps/api/openapi.json` describes the API in OpenAPI 3.1. It is generated, never edited: each route declares the contracts it accepts and answers with (Zod schemas from `libs/contracts`), the same declarations validate requests and responses while the API runs, and `pnpm openapi:generate` writes them down. Commit the file with the change that alters it, so that a change to the API shows in review; `pnpm check` fails when it is out of date or does not pass the linter.

Every route follows one template. A resource declares its routes with `resource()` ([`apps/api/src/platform/http/resource.ts`](apps/api/src/platform/http/resource.ts)), which gives one decorator for each row of the template (list, create, read, read by slug, update, delete, action), and the compiler checks each handler against its contracts. A route that is no row of a resource is written by hand from the same parts. Either way the description is not generated for a route that breaks the template, such as a `PUT`, a `DELETE` that answers with a body, an operation id whose verb disagrees with the method, or a parameter nobody described; the message names the route and the rule. The generated file is then linted with the rules in [`apps/api/redocly.yaml`](apps/api/redocly.yaml).

Within a version (`/api/v1`) the API only grows. On a pull request, CI compares the description with the base branch and fails if a route, a field or an operation id was removed, a type changed, or a request field became required. Such a change ships as a new version of that route.

## Contributing

Run `pnpm check` before opening a pull request. Much of what a review would otherwise ask for is a lint rule. The rule sets are defined in [`eslint.config.js`](eslint.config.js), each with its reason next to it:

- **Code quality, in every project:** the strict type-checked set of typescript-eslint, and the recommended sets of `eslint-plugin-sonarjs` and `eslint-plugin-regexp`. A sonarjs rule is switched off, by name, where another rule or the compiler already reports the same thing, or where it reads a library this project does not use.
- **Structure:** which folder and which project may import which ([`tools/eslint-plugin/src/architecture.js`](tools/eslint-plugin/src/architecture.js) and the tags in each `project.json`).
- **How the API uses NestJS** ([`tools/eslint-plugin/src/nest.js`](tools/eslint-plugin/src/nest.js)): what a client sent reaches a handler only through a decorator that validates it; an error is thrown as a `ProblemException`; the status and headers of a route come from its contract; providers are singletons; there is no `forwardRef`, and `@Global()` only in `platform/`; the packages this project has replaced (`class-validator`, `@nestjs/swagger`, `@nestjs/config` and others) stay out. Each message says what to use instead.
- **Performance and security of the API** (`eslint-plugin-n`, `eslint-plugin-security`, `eslint-plugin-drizzle` and rules of ESLint itself): no synchronous call and no `console` while serving, no `await` in a loop; the environment is read only where it is validated; no SQL made from text, no `UPDATE` or `DELETE` without a condition; no `Math.random`; no code, command, file name or regular expression made from data.

Where a rule is wrong for one line, switch it off for that line and give the reason: `// eslint-disable-next-line <rule> -- <reason>`. A rule is not switched off for a file or a folder. [`tools/eslint-plugin/src/configuration.spec.js`](tools/eslint-plugin/src/configuration.spec.js) lints one failing example per rule through the real configuration; a new rule gets its example there.

## Licence

[Apache-2.0](LICENSE). See [`NOTICE`](NOTICE).

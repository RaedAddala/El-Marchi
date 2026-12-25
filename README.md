# El-Marchi

An open-source marketplace where several sellers offer their products in one shop. It is built to be copied: currency, country, languages and payment providers are configuration, so a fork can serve another market without changing code.

**Status:** the project is being rebuilt from scratch. What exists today is the workspace foundation: an API that answers a health check, a server-rendered web app that shows it, shared libraries, and the tooling around them. Features arrive phase by phase.

## What is in the repository

| Path             | What it is                                                           |
| ---------------- | -------------------------------------------------------------------- |
| `apps/api`       | HTTP API (NestJS on Express, ESM), served under `/api/v1`            |
| `apps/web`       | Web app (Angular, server-rendered, zoneless)                         |
| `apps/web-e2e`   | End-to-end tests (Playwright)                                        |
| `libs/contracts` | Zod schemas and types shared by the API and the web app              |
| `libs/i18n`      | Locale registry and translation catalogues (Arabic, French, English) |
| `tools/`         | Lint rules that enforce the dependency rules between folders         |
| `infra/`         | Docker Compose file for the services development needs (PostgreSQL)  |

## Requirements

- Node.js 26 (`.nvmrc`)
- pnpm 12
- Docker with Compose, for the database

## Getting started

```sh
pnpm install
cp .env.example .env    # then set POSTGRES_PASSWORD in .env to any value
pnpm dev
```

`pnpm dev` starts the database, the API on port 3000 and the web app on port 4200. Open <http://localhost:4200>: the page is rendered on the server and shows the API's health status. The web server forwards `/api` and `/media` to the API, so the browser only ever talks to one origin.

## Commands

| Command                      | What it does                                                                                              |
| ---------------------------- | --------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                   | Database, API and web app together, reloading on change                                                   |
| `pnpm check`                 | Everything CI checks except the browser tests: format, lint, typecheck, unit and integration tests, build |
| `pnpm e2e`                   | End-to-end tests; starts the API and web app if they are not running                                      |
| `pnpm format`                | Format every file with Prettier                                                                           |
| `pnpm db:up`                 | Start the database and wait until it is healthy                                                           |
| `pnpm db:down`               | Stop the database, keeping its data                                                                       |
| `pnpm db:reset`              | Delete the database's data and start it empty                                                             |
| `pnpm nx <target> <project>` | One task for one project, for example `pnpm nx test api`                                                  |

Tasks run through [Nx](https://nx.dev), which builds what a task depends on first and caches results.

## Configuration

Every environment variable is listed in [`.env.example`](.env.example). Secrets have no default value: whatever needs one refuses to start until it is set.

## Contributing

Run `pnpm check` before opening a pull request. Lint enforces the dependency rules between folders and projects; they are defined in [`eslint.config.js`](eslint.config.js) and [`tools/eslint-plugin`](tools/eslint-plugin/src/architecture.js).

## Licence

[Apache-2.0](LICENSE). See [`NOTICE`](NOTICE).

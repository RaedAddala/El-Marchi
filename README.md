# El-Marchi

An open-source marketplace where several sellers offer their products in one shop. Currency, country, languages and payment providers are configuration, so a fork can serve another market without changing code.

It has accounts, a searchable catalogue, a storefront in Arabic, French and English, orders paid on delivery, by bank transfer or online, and a back office for sellers and staff. It is young: no store has run on it for long yet.

## Getting started

You need Node.js 26, pnpm 12 and Docker with Compose.

```sh
pnpm install
cp .env.example .env    # then set POSTGRES_PASSWORD (any value) and APP_SECRET (32 characters or more)
pnpm dev
pnpm seed               # once, in another terminal: example products, shops and accounts
```

The store is at <http://localhost:4200>, and the mail it sends at <http://localhost:8025> once [mail is on](apps/api/README.md#mail).

## Packages

| Path                                                   | What it is                                              |
| ------------------------------------------------------ | ------------------------------------------------------- |
| [`apps/api`](apps/api/README.md)                       | HTTP API (NestJS), and the variables that configure it  |
| [`apps/web`](apps/web/README.md)                       | Web app (Angular, server-rendered)                      |
| [`apps/web-e2e`](apps/web-e2e/README.md)               | End-to-end tests (Playwright)                           |
| [`libs/contracts`](libs/contracts/README.md)           | Zod schemas and types shared by the API and the web app |
| [`libs/i18n`](libs/i18n/README.md)                     | Languages and translations                              |
| [`tools/eslint-plugin`](tools/eslint-plugin/README.md) | The repository's own lint rules                         |
| [`infra`](infra/README.md)                             | Containers, and how to run a store on a server          |

## Commands

| Command                      | What it does                                               |
| ---------------------------- | ---------------------------------------------------------- |
| `pnpm dev`                   | Database, migrations, API and web app, reloading on change |
| `pnpm check`                 | Format, lint, types, tests, build, migrations up to date   |
| `pnpm e2e`                   | End-to-end tests. Stop `pnpm dev` first                    |
| `pnpm format`                | Format every file                                          |
| `pnpm db:up`, `pnpm db:down` | Start or stop the database, keeping its data               |
| `pnpm db:reset`              | Delete the data and start empty                            |
| `pnpm nx <target> <project>` | One task for one project, such as `pnpm nx test api`       |

The other `db:` commands are in the [API's README](apps/api/README.md#database).

## Documentation

- [Architecture](ARCHITECTURE.md)
- [Running a store](infra/README.md)
- [Making it your own](docs/forking.md): another country, language, way to pay or look
- [Design](docs/design/README.md)
- [Contributing](docs/CONTRIBUTING.md) and [Security](docs/SECURITY.md)

## Licence

[Apache-2.0](LICENSE). See [`NOTICE`](NOTICE).

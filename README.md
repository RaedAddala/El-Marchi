# El-Marchi

An open-source marketplace where several sellers offer their products in one shop. It is built to be copied: currency, country, languages and payment providers are configuration, so a fork can serve another market without changing code.

**Status:** the project is being rebuilt from scratch, phase by phase. What works today: accounts (signing up and in, sessions, roles, mail, sign-in codes), the catalogue with search, a storefront in Arabic, French and English, orders paid on delivery, by bank transfer or online, and a back office for sellers and staff. Delivery to production comes next.

## What is in the repository

| Path             | What it is                                                                   |
| ---------------- | ---------------------------------------------------------------------------- |
| `apps/api`       | HTTP API (NestJS on Express, ESM), served under `/api/v1`                    |
| `apps/web`       | Web app (Angular, server-rendered, zoneless)                                 |
| `apps/web-e2e`   | End-to-end tests (Playwright)                                                |
| `libs/contracts` | Zod schemas and types shared by the API and the web app                      |
| `libs/i18n`      | Locale registry and translation catalogues (Arabic, French, English)         |
| `tools/`         | The repository's own lint rules                                              |
| `infra/`         | Docker Compose file for the services development needs (PostgreSQL, Mailpit) |

## Requirements

- Node.js 26 (`.nvmrc`)
- pnpm 12
- Docker with Compose, for the development database and for the API's tests, which start a PostgreSQL of their own

## Getting started

```sh
pnpm install
cp .env.example .env    # then set POSTGRES_PASSWORD (any value) and APP_SECRET (32 characters or more) in .env
pnpm dev
```

`pnpm dev` starts the database, applies the migrations, and runs the API on port 3000 and the web app on port 4200. Open <http://localhost:4200>, and run `pnpm seed` once to put something on the shelves. Pages are rendered on the server. The web server forwards `/api` and `/media` to the API, so the browser only ever talks to one origin.

## Commands

| Command                      | What it does                                                                                                                                                                                                                                                                        |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                   | Database, migrations, API and web app together, reloading on change                                                                                                                                                                                                                 |
| `pnpm check`                 | What CI checks on every push, except the browser tests: format, lint, typecheck, tests, build, migrations up to date                                                                                                                                                                |
| `pnpm e2e`                   | End-to-end tests in a browser. Starts the database, the API and the web app itself, so stop `pnpm dev` first. `E2E_MAIL=off` tests a store without mail, `E2E_FIREFOX=on` also uses Firefox (after `pnpm exec playwright install firefox`). Ends with tests of the production build |
| `pnpm format`                | Format every file with Prettier                                                                                                                                                                                                                                                     |
| `pnpm db:up`                 | Start the database and wait until it is healthy                                                                                                                                                                                                                                     |
| `pnpm db:admin`              | Create the first administrator (see "Accounts")                                                                                                                                                                                                                                     |
| `pnpm db:down`               | Stop the database, keeping its data                                                                                                                                                                                                                                                 |
| `pnpm db:reset`              | Delete the database's data and start it empty                                                                                                                                                                                                                                       |
| `pnpm db:migrate`            | Apply the migrations the database has not run yet                                                                                                                                                                                                                                   |
| `pnpm db:generate --name=x`  | Write a migration for what changed in the `*.schema.ts` files                                                                                                                                                                                                                       |
| `pnpm db:check`              | Fail if the schema files changed without a migration                                                                                                                                                                                                                                |
| `pnpm db:studio`             | Browse the database with Drizzle Studio                                                                                                                                                                                                                                             |
| `pnpm nx <target> <project>` | One task for one project, for example `pnpm nx test api`                                                                                                                                                                                                                            |

Tasks run through [Nx](https://nx.dev), which builds what a task depends on first and caches results.

## Configuration

Every environment variable is listed and explained in [`.env.example`](.env.example). The store's name, currency, country and languages are there, not in the code. The API checks all of them when it starts and refuses to run with a message that names each variable that is missing or wrong. Secrets have no default value.

`NODE_ENV` is the one variable that is not in `.env`: `pnpm dev` sets it to `development`, and a deployment sets `production`.

## Database

Each API module keeps its tables in a `*.schema.ts` file next to its code. After changing one, run `pnpm db:generate --name=what_changed` and commit the new folder under `apps/api/drizzle`; `pnpm check` fails if you forget. Migrations are applied by `pnpm db:migrate` (which `pnpm dev` runs for you), or in a deployment by `node dist/migrate.js` before the new version starts.

## Accounts

Anyone can sign up as a customer; the other roles (`seller`, `manager`, `admin`) are given by an administrator. To create the first one, set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in `.env`, run `pnpm db:admin` (in a deployment, `node dist/create-admin.js`), and empty the password again.

Sellers and staff find the back office at `/<language>/manage`, and in the menu under their name. A seller sees the orders, products, sales and delivery fees of their own shop. A manager sees those of all shops, and departments, shops, refunds and accounts. An administrator also changes accounts, and has the sign-in log, the failed tasks and the settings. For everybody else the page does not exist.

`PUBLIC_ORIGIN` is the address people open the store on. The API accepts a request that changes something only from there: the browser has to say so, the request has to carry the header `X-CSRF-Protection: 1`, and its body has to be JSON. Every route of the API says in the code who may call it; one that does not is refused to everybody, and `pnpm check` fails.

People can take a copy of everything the store knows of them, and delete their account, on their profile page. The last administrator and the owner of a shop cannot be deleted before somebody else has taken over.

## Mail

A store works without mail. Then nobody can reset a forgotten password themselves (an administrator can), email addresses count as confirmed, and there are no notices and no sign-in codes; `GET /api/v1/config` says so. Set `SMTP_URL` and `MAIL_FROM` to switch all of it on.

`pnpm dev` also starts [Mailpit](https://mailpit.axllent.org), which catches every mail and shows it at <http://localhost:8025>. To use it, set `SMTP_URL=smtp://localhost:1025` and `MAIL_FROM=shop@localhost` in `.env`.

Mails are sent by jobs, which wait in the database until they succeed. The texts are in `libs/i18n/messages/mail`, one file for each language. With mail on, an administrator can offer sign-in codes to everyone or require them of staff (`PATCH /api/v1/settings/security`).

## Orders

An order is one payment and one parcel for each shop in it. A shop confirms, sends and delivers its own part (`POST /api/v1/seller-orders/{id}/confirm`, `ship`, `deliver`, `cancel`); until the first shop begins, the customer can cancel all of it. What was paid for a cancelled part is given back.

**Each shop says what sending costs**, by how far the parcel goes: within its city, within its region, or elsewhere in the country (`PATCH /api/v1/sellers/{id}/shipping`). A shop that has not said so cannot be ordered from. The regions of every country come from Unicode's CLDR in English; `libs/i18n/messages/regions` has the names in other languages, for Tunisia so far.

Prices include tax. `STORE_TAX_RATE` shows the tax within them on the receipt. When an account is deleted, its orders stay, with their name and address for `ORDER_KEEP_YEARS`.

**Ways to pay** are chosen by `PAYMENT_PROVIDERS`. Each is a folder in [`apps/api/src/modules/payments/providers`](apps/api/src/modules/payments/providers) with a README: [`manual`](apps/api/src/modules/payments/providers/manual/README.md) (cash on delivery, bank transfer) needs no account anywhere, [`stripe`](apps/api/src/modules/payments/providers/stripe/README.md) and [`konnect`](apps/api/src/modules/payments/providers/konnect/README.md) take cards on a page of their own. The checkout offers those that support the currency of the store. [How to add one](apps/api/src/modules/payments/providers/README.md).

An order is paid online only when the store has asked the provider, never because somebody came back from its page. Staff give money back with `POST /api/v1/orders/{id}/refunds`; `GET /api/v1/refunds?status=by_hand` lists what a person has to send.

## Example data

`pnpm seed` fills a development store with 194 products in 24 categories, six shops, past orders and an account for each role, and prints how to sign in. The products and their pictures come from [DummyJSON](https://dummyjson.com); they are fetched once and kept in `var/seed-cache`. Running it again adds only what is missing.

```sh
pnpm seed                  # everything
pnpm seed --count=50       # only so many products
pnpm seed --no-images      # without pictures
pnpm seed --offline        # with what an earlier run fetched
pnpm seed --reset          # first removes the catalogue and the example accounts
```

`--reset` removes every order, product, category and shop, also the ones the command did not make. The command refuses to run in production.

## Web app

`apps/web` is an Angular app rendered on the server. `core/` holds the API client, language and session, `ui/` the design system, `layout/` what is around every page and `features/` the pages. [docs/design](docs/design/README.md) explains the look; <http://localhost:4200/en/gallery> shows every component while developing.

The language is the first part of every address (`/ar/products`). To add one, add a line to `libs/i18n/src/locales.ts` and a file to `messages/web`, `messages/manage` and `messages/mail`, then list it in `STORE_LOCALES`.

In a deployment, `node dist/server/server.mjs` serves the pages and hands `/api` and `/media` on to the API, so the store has one address. Set these, or all visitors share one limit of requests and the sign-in protection sees a single address:

- `TRUST_PROXY=1` for the API: the web server in front of it says who is visiting.
- `WEB_TRUST_PROXY` for the web server: how many proxies (a load balancer, a CDN) stand in front of it.
- `PUBLIC_ORIGIN` for both: the address people open. The web server answers for that host only; `NG_ALLOWED_HOSTS` adds others.

Pages for visitors who are not signed in may be kept by a shared cache for a minute; every other page is marked `private, no-store`.

## Files and images

Uploaded files are kept in one of two places, chosen by `STORAGE_DRIVER`:

- `local` (the default): a folder on the machine, `STORAGE_LOCAL_ROOT`. The API serves the files itself at `/media/<key>`. With `pnpm dev` the folder is `apps/api/var/storage`, which git ignores.
- `s3`: a bucket of any S3-compatible service (Amazon S3, Cloudflare R2, a self-hosted server), set with the `S3_*` variables. Browsers read the files from `S3_PUBLIC_URL`, the bucket's public address or the CDN in front of it, and never through the API. The bucket has to be publicly readable, and the key has to be allowed to read, write and delete its objects and to list it.

Either way a file is written once and never changed, so every copy may be cached for a year.

Every Monday, files that no database row knows of are deleted once they are a day old. So a folder or bucket belongs to one database: never point a second one, such as a copy for testing, at the same place.

An uploaded image must be a JPEG, PNG, WebP or AVIF of at most 8 MB and 50 million pixels; the type is read from the file's content, never from its name. What is stored is never the upload itself: the picture is decoded and written again as WebP at up to three widths (160, 480 and 1200 pixels, never enlarged), which also leaves out the metadata a camera adds, such as where the photograph was taken. A moment later a job adds each file as AVIF, about a third of the size; browsers take it as soon as it is there. The limits are in [`libs/contracts/src/common/media.ts`](libs/contracts/src/common/media.ts).

The tests run on the local driver. To run them on the S3 driver as well, give them a bucket through variables of their own, so that a test run never writes to the bucket in `.env`: `TEST_S3_BUCKET`, `TEST_S3_ACCESS_KEY_ID`, `TEST_S3_SECRET_ACCESS_KEY`, and `TEST_S3_REGION` and `TEST_S3_ENDPOINT` where the service needs them. Without them those tests are reported as skipped.

## How the API is written

Every route declares the contracts it takes and answers with: Zod schemas from `libs/contracts`, which the web app uses too; they are written with `zod/mini`, which keeps the web app small. They are checked while the API runs, and the compiler checks each handler against them. A field a contract does not list is never sent.

A resource declares its routes with `resource()` ([`apps/api/src/platform/http/resource.ts`](apps/api/src/platform/http/resource.ts)), one decorator for each kind of route: `List`, `Create`, `Read`, `Update`, `Delete` and `Action`. A route that is none of these is written from the same parts. Within a version (`/api/v1`) the API only grows; a change that would break a client ships as a new version of that route.

## Contributing

Run `pnpm check` before opening a pull request. Much of what a review would otherwise ask for is a lint rule. The rule sets are defined in [`eslint.config.js`](eslint.config.js), in these groups:

- **Code quality, in every project:** the strict type-checked set of typescript-eslint, and the recommended sets of `eslint-plugin-sonarjs` and `eslint-plugin-regexp`. A sonarjs rule is switched off, by name, where another rule or the compiler already reports the same thing, or where it reads a library this project does not use.
- **Structure:** which folder and which project may import which ([`tools/eslint-plugin/src/architecture.js`](tools/eslint-plugin/src/architecture.js) and the tags in each `project.json`).
- **How the API uses NestJS** ([`tools/eslint-plugin/src/nest.js`](tools/eslint-plugin/src/nest.js)): what a client sent reaches a handler only through a decorator that validates it; an error is thrown as a `ProblemException`; the status and headers of a route come from its contract; providers are singletons; there is no `forwardRef`, and `@Global()` only in `platform/`; the packages this project has replaced (`class-validator`, `@nestjs/swagger`, `@nestjs/config` and others) stay out. Each message says what to use instead.
- **Performance and security of the API** (`eslint-plugin-n`, `eslint-plugin-security`, `eslint-plugin-drizzle` and rules of ESLint itself): no synchronous call and no `console` while serving, no `await` in a loop; the environment is read only where it is validated; no SQL made from text, no `UPDATE` or `DELETE` without a condition; no `Math.random`; no code, command, file name or regular expression made from data.

Where a rule is wrong for one line, switch it off for that line and give the reason: `// eslint-disable-next-line <rule> -- <reason>`. A rule is not switched off for a file or a folder. Comments follow the same thought: none says what the code says, only a reason that the code cannot show.

## Licence

[Apache-2.0](LICENSE). See [`NOTICE`](NOTICE).

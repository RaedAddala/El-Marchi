# API

The HTTP API of the store: NestJS on Express, PostgreSQL through Drizzle, served under `/api/v1`. How a request passes through it is in [ARCHITECTURE.md](../../ARCHITECTURE.md#a-request-to-the-api).

```sh
pnpm nx serve api    # needs the database: pnpm db:up && pnpm db:migrate
pnpm nx test api     # starts a PostgreSQL of its own in Docker
```

| Path            | What it is                                                                 |
| --------------- | -------------------------------------------------------------------------- |
| `src/platform/` | What every module uses: configuration, database, HTTP, jobs, mail, storage |
| `src/modules/`  | The shop, one folder for each area                                         |
| `drizzle/`      | Migrations                                                                 |
| `scripts/`      | Example data, and the check that migrations are up to date                 |
| `test/`         | Tests, which go through HTTP                                               |

## Configuration

Variables are read from `.env` at the root of the repository. The API checks them all when it starts and names each one that is missing or wrong. `NODE_ENV` is not among them: the commands and the images set it.

| Variable                                                           | What it is                                                                                 |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `API_PORT`                                                         | 3000                                                                                       |
| `PUBLIC_ORIGIN`                                                    | The one address browsers use: scheme and host, no path. `https` in production              |
| `DATABASE_URL`                                                     | Percent-encode special characters of the password                                          |
| `LOG_LEVEL`                                                        | `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent`                             |
| `TRUST_PROXY`                                                      | Number of proxies in front of the API. The production stack sets it                        |
| `APP_SECRET`                                                       | At least 32 characters: `openssl rand -base64 32`                                          |
| `STORE_NAME`, `STORE_CURRENCY`, `STORE_COUNTRY`, `STORE_TIME_ZONE` | Name, ISO 4217 currency, ISO 3166-1 country, IANA time zone                                |
| `STORE_LOCALES`, `STORE_DEFAULT_LOCALE`                            | Languages of `libs/i18n`, comma-separated, and the one to fall back to                     |
| `STORE_TAX_RATE`                                                   | In percent, to show the tax within the prices on a receipt. Empty: not shown               |
| `ORDER_UNPAID_EXPIRY_MINUTES`                                      | Time to pay online before the order is given up and the stock goes back                    |
| `ORDER_KEEP_YEARS`                                                 | How long an order keeps the name and address of a deleted account. Your law decides        |
| `SMTP_URL`, `MAIL_FROM`                                            | [Mail](#mail) is on when both are set. `smtps://` insists on encryption                    |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`                          | Read by `pnpm db:admin` only                                                               |
| `STORAGE_DRIVER`, `STORAGE_LOCAL_ROOT`, `S3_…`                     | [Files](#files)                                                                            |
| `PAYMENT_PROVIDERS`                                                | Comma-separated. Each has [variables of its own](src/modules/payments/providers/README.md) |

The web server's variables are in [its README](../web/README.md#configuration), those of a deployment in [infra](../../infra/README.md).

## Database

Each module keeps its tables in a `*.schema.ts` file. After changing one, write a migration and commit it.

| Command                                | What it does                                                 |
| -------------------------------------- | ------------------------------------------------------------ |
| `pnpm db:generate --name=what_changed` | Write a migration for the changed schema files               |
| `pnpm db:migrate`                      | Apply new migrations. `pnpm dev` and the API's image do this |
| `pnpm db:check`                        | Fail if a schema changed without a migration                 |
| `pnpm db:studio`                       | Browse the database                                          |
| `pnpm db:admin`                        | Create the first administrator                               |
| `pnpm seed`                            | Load example data                                            |

`pnpm seed` prints how to sign in, and running it again adds only what is missing. Products and pictures come from [DummyJSON](https://dummyjson.com) and are kept in `var/seed-cache`. Its options are `--count=50`, `--no-images`, `--offline` and `--reset`, which first removes **every** order, product, category and shop.

## Accounts

Anyone can sign up as a customer; an administrator gives the other roles. For the first administrator, set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`, run `pnpm db:admin` and empty the password again.

| Role      | Can                                                                     |
| --------- | ----------------------------------------------------------------------- |
| `seller`  | See the orders, products, sales and delivery fees of their own shop     |
| `manager` | See those of all shops, and departments, shops, refunds and accounts    |
| `admin`   | Also change accounts, and see the sign-in log, failed jobs and settings |

## Mail

A store works without mail. Then only an administrator can reset a forgotten password, addresses count as confirmed, and there are no notices and no sign-in codes.

While developing, set `SMTP_URL=smtp://localhost:1025` and `MAIL_FROM=shop@localhost`: [Mailpit](https://mailpit.axllent.org), which `pnpm dev` starts, shows every mail at <http://localhost:8025>.

## Orders and payments

An order is one payment and one parcel for each shop in it. Each shop confirms, sends and delivers its own part; until the first one begins, the customer can cancel all of it. A shop has to set its delivery fees before anybody can order from it.

`PAYMENT_PROVIDERS` chooses the [ways to pay](src/modules/payments/providers/README.md).

## Files

- `STORAGE_DRIVER=local` keeps uploads in `STORAGE_LOCAL_ROOT`, a folder relative to `apps/api`.
- `STORAGE_DRIVER=s3` uses any S3-compatible bucket. `S3_ENDPOINT` stays empty for Amazon; the other `S3_*` variables are required. Browsers read from `S3_PUBLIC_URL`, so the bucket must be publicly readable, and the key must be allowed to read, write, delete and list.

Pictures are decoded and stored again as WebP and AVIF in up to three widths; the upload itself is never kept. The limits are in [`media.ts`](../../libs/contracts/src/common/media.ts).

**A folder or bucket belongs to one database.** Files that no row knows of are deleted every week, so never point a second database at the same place.

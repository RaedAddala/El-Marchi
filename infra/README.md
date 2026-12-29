# Running a store

| File                      | What it is                                                                |
| ------------------------- | ------------------------------------------------------------------------- |
| `compose.yaml`            | Development: PostgreSQL and Mailpit                                       |
| `compose.production.yaml` | The whole store on one server                                             |
| `compose.test.yaml`       | Added to it by the [end-to-end tests](../apps/web-e2e/README.md)          |
| `Dockerfile`              | The images `proxy`, `api` and `web`, and `seed`, which is never published |
| `caddy/`                  | The proxy, and the page shown while the store is down                     |

A store is four containers: Caddy, the web server, the API and PostgreSQL. Only Caddy can be reached from outside, and it gets the certificate by itself.

## Start

You need a server with 4 GB of memory and Docker Engine 27 or newer with Compose. A public store also needs a domain that points to it, and ports 80 and 443 open (TCP, and 443 also UDP).

```sh
git clone <address of the repository> store && cd store
cp .env.example .env
```

In `.env`, set these, and the store itself as in [Making it your own](../docs/forking.md):

| Variable                                         | To                                                                           |
| ------------------------------------------------ | ---------------------------------------------------------------------------- |
| `PUBLIC_ORIGIN`                                  | `https://shop.example`, or `https://localhost` to try it out                 |
| `POSTGRES_PASSWORD`                              | Letters and digits: `openssl rand -hex 24`                                   |
| `APP_SECRET`                                     | `openssl rand -base64 32`                                                    |
| `SMTP_URL`, `MAIL_FROM`                          | A mail service. Without it, nobody can reset a forgotten password themselves |
| `POSTGRES_SHARED_BUFFERS`, `POSTGRES_CACHE_SIZE` | A quarter and a half of the server's memory, if it has not 4 GB              |
| `TRUSTED_PROXIES`                                | Address ranges of a CDN in front, separated by spaces. Empty: none           |

`COMPOSE_FILE` in `.env` makes a plain `docker compose` mean the production stack.

```sh
docker compose up --build --detach --wait
```

On `https://localhost` the browser warns, because Caddy signed the certificate itself.

**The first administrator:**

```sh
read -rs SEED_ADMIN_PASSWORD && export SEED_ADMIN_PASSWORD    # 12 characters or more
docker compose run --rm -e SEED_ADMIN_EMAIL=you@shop.example -e SEED_ADMIN_PASSWORD api node dist/create-admin.js
```

**Example data**, never in a store that others can reach, because its passwords are public:

```sh
docker compose run --build --rm seed --count=60
```

## Newer versions

```sh
git pull
docker compose up --build --detach --wait
```

The API applies new migrations as it starts. Visitors see a "closed for a moment" page for a few seconds.

**Without building on the server:** pushing the tag `v1.2.3` makes the [release workflow](../.github/workflows/release.yml) publish the images as `1.2.3`. Make the three packages public on GitHub, or run `docker login ghcr.io` on the server. Then set `IMAGE_PREFIX=ghcr.io/<owner>/<repository>` (lower case) and `VERSION=1.2.3` in `.env`, and run:

```sh
docker compose pull && docker compose up --no-build --detach --wait
```

To go back, name the older version. Migrations are not undone, so it may not fit the newer database.

Do not raise the major version of the `postgres` image on its own: a new PostgreSQL cannot read the files of the old one.

## Watching it

- `docker compose ps` shows which containers are healthy, `docker compose logs --follow api` the log, one JSON object a line.
- A request has one id everywhere: `uuid` in Caddy's log, `req.id` in the API's, `requestId` in the web server's, and `X-Request-Id` in the API's answers.
- The back office shows an administrator the failed jobs, such as mails that could not be sent.

## Limits

- **Nothing is backed up.** What a store cannot lose is in the volumes `postgres-data` and `storage`, and in `.env`.
- **One API container.** Rate limits, sign-in attempts and cached answers are in its memory.
- **Caddy limits sizes and times, not the number of requests.** A store under attack belongs behind a CDN named in `TRUSTED_PROXIES`; without that, all its visitors count as one.
- **IPv6** is on between the containers, so that visitors keep their own address and rate limit. If the server's kernel has none, remove `networks` at the end of `compose.production.yaml`, and publish no IPv6 address for the domain.
- To use a database elsewhere, change `DATABASE_URL` in `compose.production.yaml`.

## When changing these files

- Keep-alive times grow from the outside in: Caddy closes idle connections after 60 seconds, the servers after 65. The other way round, requests fail now and then.
- Containers get 15 seconds to stop, because the servers give running requests ten.
- The proxy needs `NET_BIND_SERVICE`: its binary does not start without it.
- The database sorts with ICU, or capitals would come first and "é" after "z". This is fixed when the volume is created.
- Its health check names a host, because PostgreSQL answers on its socket before it is ready.
- Caddy's log leaves out query strings, headers and exact addresses on purpose.

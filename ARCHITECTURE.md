# Architecture

```
browser ── Caddy ─┬─ /api/*    ── API (NestJS) ── PostgreSQL
                  ├─ /media/*  ── folder of pictures
                  └─ the rest  ── web server (Angular) ── API
```

Everything has one address, so there is no CORS and the session is a cookie no script can read. PostgreSQL is the only service with state, the job queue included: there is no Redis and no message broker.

## Parts

| Where            | What                                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `libs/contracts` | A Zod schema for everything sent or answered, shared by both apps                                                                                |
| `libs/i18n`      | The languages and all texts                                                                                                                      |
| `apps/api`       | `platform/`: configuration, database, HTTP, jobs, mail, storage. `modules/`: identity, store, catalog, cart, shipping, orders, payments, privacy |
| `apps/web`       | `core/` (API client, language, session), `ui/` (design system), `layout/`, and `features/`, one folder for each area of pages                    |

Who may import whom is a lint rule: [`architecture.js`](tools/eslint-plugin/src/architecture.js). A module is used through its `index.ts` only.

## A request to the API

1. Caddy gives it an id and passes on the visitor's address.
2. Guards apply the rate limit, find the session, check that the request comes from the store's own pages, and check the role. **A route that does not say who may call it is refused to everybody.**
3. The controller receives input a schema has checked, and calls a service.
4. The service decides, in a transaction where several things change. Only `*.queries.ts` files touch the database.
5. The answer passes through its schema, so undeclared fields are never sent. Failures follow RFC 9457, with a `code` the web app has a text for.

Routes are declared with [`resource()`](apps/api/src/platform/http/resource.ts). Within `/api/v1` the API only grows; a breaking change ships as a new version of that route.

Slow work, such as mail, is a job queued in the same transaction as its cause: either both happen or neither.

## A page

The web server renders it with the visitor's cookies, language and address, and sends along the API's answers, so the browser does not ask again. Pages for visitors who are not signed in may be cached for a minute; the browser fills in what is personal, such as the cart. State is held in signals.

## Decisions

- **Sessions, not tokens.** The cookie holds a random value, the database only its hash. It changes every hour, and an old one that comes back ends the session.
- **Money** is a whole number in the smallest unit of the currency.
- **Payments:** a provider's message only makes the store ask the provider. Nothing else marks an online order as paid.
- **An order copies** the names, prices and fees it was made with.
- **Prices include tax.** There is no tax engine, no second currency and no payout to sellers.
- **One API process.** Rate limits, sign-in throttling and the catalogue cache live in its memory.

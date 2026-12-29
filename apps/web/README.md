# Web app

The storefront and the back office: Angular, server-rendered and zoneless, styled with Tailwind.

```sh
pnpm dev             # with the API and the database, at http://localhost:4200
pnpm nx build web
```

| Path                | What it is                                                                     |
| ------------------- | ------------------------------------------------------------------------------ |
| `src/app/core/`     | API client, language, session, cart: what features share                       |
| `src/app/ui/`       | The [design system](../../docs/design/README.md). Knows no API and no language |
| `src/app/layout/`   | Header, footer, search                                                         |
| `src/app/features/` | One folder for each area of pages. None imports another                        |
| `src/server/`       | Security headers, error pages, sitemap of the web server                       |
| `src/styles.css`    | Colours, type and sizes                                                        |

- The language is the first part of every address (`/ar/products`), and the back office is at `/<language>/manage`.
- Every component is shown at <http://localhost:4200/en/gallery>, in development only.
- Texts are in [`libs/i18n`](../../libs/i18n/README.md), never in a template.
- The development server passes `/api/` and `/media/` on to the API (`proxy.conf.mjs`), as Caddy does in production.

## Configuration

Read by the web server only; everything else comes from the API.

| Variable           | What it is                                                            |
| ------------------ | --------------------------------------------------------------------- |
| `API_INTERNAL_URL` | Where the web server reaches the API. Keep it in step with `API_PORT` |
| `PUBLIC_ORIGIN`    | The address browsers use                                              |
| `WEB_PORT`         | 4000                                                                  |
| `WEB_TRUST_PROXY`  | Number of proxies in front of it. The production stack sets it        |
| `NG_ALLOWED_HOSTS` | Hosts it answers for besides that of `PUBLIC_ORIGIN`, comma-separated |

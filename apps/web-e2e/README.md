# End-to-end tests

Playwright tests that use the store as a visitor would.

```sh
pnpm exec playwright install chromium    # once
pnpm e2e
```

This starts the database, the API, the web app and a stand-in for the payment provider. Stop `pnpm dev` first, because the tests need settings of their own.

| Variable         | What it does                                                               |
| ---------------- | -------------------------------------------------------------------------- |
| `E2E_MAIL=off`   | Tests a store without mail                                                 |
| `E2E_FIREFOX=on` | Also uses Firefox, after `pnpm exec playwright install firefox`            |
| `E2E_ORIGIN`     | Tests a store that already runs there, and adds the tests in `production/` |

## Against the production images

As CI does:

```sh
export COMPOSE_FILE=infra/compose.production.yaml:infra/compose.test.yaml
export PUBLIC_ORIGIN=https://localhost E2E_ORIGIN=https://localhost
docker compose up --build --detach --wait
docker compose run --build --rm seed --count=60
pnpm nx build web
pnpm --filter @el-marchi/web-e2e exec playwright test
docker compose down
```

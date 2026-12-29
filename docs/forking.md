# Making it your own

Another country needs settings; another language, a line and three files of text; another way to pay, a folder. For the last two, the tests tell you what is still missing.

## Another country

Everything is in `.env`:

| Variable                                | Example for France | What follows from it                                                                                   |
| --------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------ |
| `STORE_NAME`                            | `Le Marché`        | Titles, mails                                                                                          |
| `STORE_COUNTRY`                         | `FR`               | Regions in addresses, and how dates and numbers are written. `GB`, not `UK`                            |
| `STORE_CURRENCY`                        | `EUR`              | Every price                                                                                            |
| `STORE_TIME_ZONE`                       | `Europe/Paris`     | Times on pages and in mails                                                                            |
| `STORE_LOCALES`, `STORE_DEFAULT_LOCALE` | `fr,en` and `fr`   | The languages offered, and the one to fall back to                                                     |
| `STORE_TAX_RATE`                        | `20`               | The tax within the prices, shown on the receipt                                                        |
| `PAYMENT_PROVIDERS`                     | `manual,stripe`    | The ways to pay. Each has [variables of its own](../apps/api/src/modules/payments/providers/README.md) |
| `ORDER_KEEP_YEARS`                      | `10`               | How long an order keeps the name of a deleted account                                                  |

1. Choose currency and country once: orders and prices keep the ones they were made with. If the store held example data, run `pnpm seed --reset`.
2. Regions come in English from Unicode's CLDR. Add names in your languages to `libs/i18n/messages/regions/<language>.json` by ISO 3166-2 code, such as `"FR-IDF": "Île-de-France"`, and start the API again.
3. Each shop sets its delivery fees in the back office. Until then nobody can order from it.
4. Two pages know no settings, because they are shown when nothing else works. Edit their name and languages by hand: [`faults.ts`](../apps/web/src/server/faults.ts) and [`closed.html`](../infra/caddy/closed.html).

## Another language

For Spanish, `es`:

1. Add a line to `LOCALES` in [`locales.ts`](../libs/i18n/src/locales.ts): the code, the language's own name for itself, and `ltr` or `rtl`.
2. Copy `en.json` to `es.json` in `messages/web`, `messages/manage` and `messages/mail` of `libs/i18n`, and translate. Names in braces stay as they are. A plural needs `other` and every form your language has: English has two, Arabic six. No check looks at these forms.
3. Name it in `STORE_LOCALES` and start the store again.
4. Run `pnpm check`, which fails for a missing text or parameter.

The font has Latin and Arabic letters. For another script, add one in `apps/web/src/styles.css`. Categories need a name in each language; the back office asks for it.

## Another way to pay

Follow ["Adding one"](../apps/api/src/modules/payments/providers/README.md#adding-one), then try it in the provider's sandbox: only that shows whether the stand-in you wrote behaves like the real one.

## Another look

Colours, sizes and fonts are at the top of `apps/web/src/styles.css`; [Design](design/README.md) says what each is for. The icon is `apps/web/public/favicon.svg`.

## Keep

The licence is [Apache-2.0](../LICENSE): keep it and [`NOTICE`](../NOTICE), and say what you changed.

# `@el-marchi/i18n`

The languages of the store and all its texts, in ICU message format.

| Path                 | What it is                                                                 |
| -------------------- | -------------------------------------------------------------------------- |
| `src/locales.ts`     | The registry: code, own name and direction of each language                |
| `src/negotiation.ts` | Picks a language from what the visitor's browser asks for                  |
| `messages/web/`      | The storefront                                                             |
| `messages/manage/`   | What only the back office needs                                            |
| `messages/mail/`     | Mails                                                                      |
| `messages/regions/`  | Names of regions by ISO 3166-2 code. Optional: a missing one is in English |

A text exists in every language: `pnpm check` fails for one that is missing or has lost a parameter. To add a language, follow [Making it your own](../../docs/forking.md#another-language).

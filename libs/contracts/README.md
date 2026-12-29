# `@el-marchi/contracts`

A Zod schema, and its type, for everything the API receives or answers. The API validates with them and the web app reads with them, so neither can drift from the other.

- One folder for each area of the shop; `common/` has pagination, problems, money and media.
- Written with `zod/mini`, which keeps the web app small.
- Each `problems.ts` lists the error codes of its area. The web app finds the text of a code under `problems.<code>` in `libs/i18n`.
- A schema only grows. A breaking change is a new version of the route.
- Money is a whole number in the smallest unit of its currency.

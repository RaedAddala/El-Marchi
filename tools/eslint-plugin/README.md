# `@el-marchi/eslint-plugin`

Lint rules for what a review would otherwise have to catch. [`eslint.config.js`](../../eslint.config.js) decides which files each applies to.

| File                    | What it enforces                                                                                                                 |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `src/architecture.js`   | Which module, layer or feature may import which                                                                                  |
| `src/nest.js`           | Declared access on every route, validated input, problem errors, and no global modules, `forwardRef` or request-scoped providers |
| `src/web.js`            | Requests through `core/api`, translated templates, logical directions, no raw HTML                                               |
| `src/banned-imports.js` | Shared by the rules that ban an import                                                                                           |

A new API module has to be added to `API_MODULE_DEPENDENCIES` in `architecture.js` before it can import another.

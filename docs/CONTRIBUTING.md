# Contributing

Set the project up as the [README](../README.md#getting-started) says, and read the [architecture](../ARCHITECTURE.md). For anything larger than a fix, open an issue first. Report a weakness [privately](SECURITY.md) instead.

Before a pull request:

```sh
pnpm check    # format, lint, types, tests, build
pnpm e2e      # if it can be seen in a browser
```

- One pull request changes one thing and says why.
- A change of behaviour comes with a test that fails without it. Tests go through HTTP or a browser; code only tests need stays out of the application.
- A new text exists in every language, a new variable in `.env.example` and the package's README, a changed table in a migration.
- Prefer what the platform has: an HTML element or a line of CSS before a component, a component before a library.
- Comments give a reason the code cannot show, in a line. Configuration files have none: what needs explaining goes in the README next to them.

## Lint

The rules are in [`eslint.config.js`](../eslint.config.js) and [`tools/eslint-plugin`](../tools/eslint-plugin/README.md), and each message says what to do instead. Where one is wrong, switch it off for that line with a reason: `// eslint-disable-next-line <rule> -- <reason>`. Never for a file or a folder.

A later block of `eslint.config.js` replaces a rule's options instead of adding to them, so repeat those that should stay.

## Dependencies

- A new dependency needs a reason in the pull request. One that several packages use has its version in the catalog of `pnpm-workspace.yaml`.
- A version must be public for a day before it installs.
- Install scripts run only for packages set to `true` under `allowBuilds`. The others work without theirs; a new one fails the install until somebody has looked at it.
- TypeScript stays below 6.1 until Angular, typescript-eslint and Nx accept a newer one.
- The `minimatch` override replaces a vulnerable version that Nx pins. Remove it once Nx has a newer one.

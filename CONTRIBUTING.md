# Contributing to VSRepoPrisma7Adapter

🇺🇸 English | [🇧🇷 Português](./CONTRIBUTING.pt-BR.md)

Contributions are very welcome — bug reports, features and documentation. This repository is the **Prisma 7 adapter** (`@vsrepo/prisma7-adapter`) for [VSRepository](https://github.com/VSRepository/VSRepository); knowing which half your change belongs to is the fastest way to get it merged.

## Scope: this adapter vs. the core

| Your change belongs in…                                                       | When                                                                                                                                                                                         |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **this repository (`@vsrepo/prisma7-adapter`)**                               | Anything Prisma-specific: translating a `VSRepoWhere`, `Ordering` or `select`/`relations` into Prisma arguments, resolving relations on writes, mapping Prisma errors, provider limitations. |
| **[core (`vsrepo`)](https://github.com/VSRepository/VSRepository)**           | The repository class, the `@DynamicMethod`/`@QueryMethod` decorators, the name-parsing engine, the query builders, soft-delete, logging, and the `VSRepoAdapter` contract itself.            |

If a behavior is the same for every ORM, it most likely belongs to the core. When in doubt, open an issue here and we'll sort it out.

## Reporting a bug

Open an **Issue** using the [Bug report form](https://github.com/VSRepository/VSRepoPrisma7Adapter/issues/new?template=bug_report.yml), which asks for:

1. Versions of `vsrepo`, the adapter, Prisma, the database provider and Node.js.
2. What you expected, and what happened instead.
3. A minimal reproduction: the Prisma model, the repository and the call that misbehaves.
4. The full error, including the stack and any `VSRepoAdapterError`/`AdapterErrorCode`.

## Requesting a feature

Open an **Issue** with the [Feature request form](https://github.com/VSRepository/VSRepoPrisma7Adapter/issues/new?template=feature_request.yml), describing the use case. Check the [scope](#scope-this-adapter-vs-the-core) first.

## Submitting a pull request

1. **Fork** the project and clone your fork.
2. **Create a branch** off `main`, named after the change.
3. **Make the change.** Keep the commit history readable — [Conventional Commits](https://www.conventionalcommits.org/), with the description written in Portuguese, as the rest of the history is.
4. **Run the local gate**: `bun run full-validation` (typecheck + lint + format:check + unit tests). If your change touches database behavior, also run the integration tests for the affected providers (see [Integration tests](#integration-tests)).
5. **Push** the branch and open a **Pull Request** against `main`.

A good PR description answers:

- **What** changed and **why** — the problem, not just the diff.
- **How** you verified it — which tests were added, what you ran, and on which providers.
- **Whether it breaks anything** — a changed return type, a renamed option, a validation that now throws where it previously didn't.
- **Both languages** — if you touched the README, the English and the Portuguese version changed together, in the same PR.
- **A `CHANGELOG.md` entry**, if the change is user-facing (English and Portuguese sections). Documentation-only and internal changes don't need one.

## Review

Every PR runs the full CI suite before it can be merged, and every PR gets a review.

## Code of conduct

Be respectful and assume good faith. Reviews are about the code, not the person who wrote it. Harassment or personal attacks of any kind are not tolerated in issues, PRs, or discussions.

## Reporting a security issue

Please don't open a public issue for a vulnerability. Report it privately, as described in the [security policy](./SECURITY.md).

---

## Setting up

| Tool       | Version |
| ---------- | ------- |
| Node.js    | 22+     |
| Bun        | latest  |
| TypeScript | 7.x     |

```bash
bun install
bun run prisma:generate
```

`prisma:generate` generates a Prisma Client for each supported provider (PostgreSQL, SQL Server, SQLite, MySQL and CockroachDB). The typecheck needs them, so run it after installing. To generate just one, use `prisma:generate:<provider>`.

## Scripts

| Script                     | What it does                                                                                      |
| -------------------------- | ------------------------------------------------------------------------------------------------- |
| `bun run full-validation`  | `typecheck` + `lint` + `format:check` + `test` — the gate to run before opening a PR.             |
| `bun run build`            | `clean` + `tsc -p tsconfig.build.json` — compiles `src/` into `dist/`.                            |
| `bun run test`             | `vitest run` — runs every `src/**/*.spec.ts` once (unit tests, no database needed).               |
| `bun run test:cov`         | The same, with a coverage report. `test:watch` runs in watch mode.                                |
| `bun run typecheck`        | `tsc --noEmit` — type validation.                                                                 |
| `bun run lint`             | `oxlint --type-aware src/ test/` (`lint:fix` applies the safe fixes).                             |
| `bun run format:check`     | Prettier in check mode over `src/**/*.ts` and `test/**/*.ts` (`format` writes).                   |
| `bun run format:docs`      | Prettier over the root `*.md` files — run it after editing the docs (`format:docs:check` checks). |
| `bun run test:integration` | Integration tests against real databases (see below).                                             |

Every other script (`prisma:migrate:*`, `prepack`, ...) is in [`package.json`](./package.json).

## Integration tests

Unit tests live next to the code, as `*.spec.ts` files under `src/`, and need no database. The integration tests live in `test/<provider>/` and share one suite (`test/shared/adapter-integration.suite.ts`), so a behavior is checked the same way on every provider.

1. Copy `.env.example` to `.env` and fill in the connection strings of the databases you want to test against.
2. Generate the client and apply the migrations for each provider, e.g.:

    ```bash
    bun run prisma:generate:postgres
    bun run prisma:migrate:postgres
    ```

3. Run the tests:

    ```bash
    bun run test:integration:postgres
    # also: :mysql, :sqlite, :sqlserver, :cockroachdb — or `bun run test:integration` for all of them
    ```

You don't need every database: SQLite runs with no server, and CI runs the full matrix on your pull request. Please do cover the providers your change can affect — behavior that differs between them is documented in [Provider-specific limitations](./README.md#provider-specific-limitations).

## Repository layout

```text
src/
  index.ts                  # public entry point
  prisma7.adapter.ts        # the adapter: implements the VSRepoAdapter contract on top of Prisma 7
  parsers/                  # where, order-by, select, include, relation-options and data parsers
  resolvers/                # provider resolution, entity merging, Prisma error mapping
  validators/               # Prisma client / value validators
  constants/                # provider capabilities
  types/                    # public and internal types
  utils/                    # entity fields, transaction helper
  **/*.spec.ts              # Vitest — unit tests live next to the code they cover
test/
  <provider>/               # integration tests per provider
  shared/                   # the suite shared by all providers
prisma/<provider>/          # schema, migrations and config used by the tests
```

`src/index.ts` is the only public surface: anything not re-exported from it is internal.

## Conventions

- **Formatting** — Prettier (see [.prettierrc](./.prettierrc)).
- **Lint** — oxlint (see [.oxlintrc.json](./.oxlintrc.json)).
- **Commits** — [Conventional Commits](https://www.conventionalcommits.org/), with the description written in Portuguese: `feat:`, `fix(scope):`, `docs:`, `test:`, `build:`, `ci:`, `style:`, `chore:`, and `version: X.Y.Z` for the release bump.
- **Docs** — the README and the CHANGELOG exist in English and Portuguese, and a change to one is a change to both.

## CI

`.github/workflows/ci.yml` runs on every push and pull request to `main`, with `concurrency` cancelling any in-flight run for the same ref.

| Job                       | Runs                                                                  | Depends on       |
| ------------------------- | --------------------------------------------------------------------- | ---------------- |
| `lint`                    | Prisma generate, typecheck, `bun run lint` and `bun run format:check` | —                |
| `test`                    | Unit tests on Node 22, 24 and 26                                      | —                |
| `integration`             | PostgreSQL, MySQL and SQLite integration tests                        | `lint`, `test`   |
| `integration-sqlserver`   | SQL Server integration tests (isolated: the image is heavy and slow)  | `lint`, `test`   |
| `integration-cockroachdb` | CockroachDB integration tests                                         | `lint`, `test`   |
| `build`                   | `bun run build`, then uploads `dist/` as an artifact                  | all of the above |

# AGENTS.md

Operating rules for human and AI contributors. Repo-local: they override external skill defaults.

## What this repo is

`onrails` is the railway-oriented primitive set for TypeScript, plus the tools to move consumers off `neverthrow` and to document the API. Library-only: no servers, no DB.

- `result`, `maybe`, `pattern`: `Result` / `ResultAsync`, `Maybe`, exhaustive `match`. Design notes: [result](packages/result/DESIGN.md) · [maybe](packages/maybe/DESIGN.md) · [pattern](packages/pattern/DESIGN.md). Worked compositions: [RECIPES.md](packages/result/RECIPES.md).
- `codemod`, `eslint-plugin`, `biome-plugin`: migration and lint rules. The codemod is a Bun CLI and ships its TypeScript source.
- `docgen`, `twoslash`: the API reference generator and the snippet extractor that `apps/docs` uses.
- `bench`, `examples`: private. `examples` holds the source of the docs snippets.

## Toolchain

- **Bun** only, at the version in `packageManager`. No npm, yarn or pnpm. The one exception is `npm publish`, in `scripts/publish.ts`.
- **Biome** for lint and format: `biome.base.json` is the shared base, `biome.json` holds the overrides of this repo. They run the `@onrails/biome-plugin` grit rules on our own `src`, except in `result`, `biome-plugin` and `bench`.
- **TypeScript** strict, from `tsconfig.base.json`. No package turns a flag off; `apps/docs` keeps the config that Next expects. Packages compile with TypeScript 7. Code that calls the compiler API imports `typescript6`, and `eslint-plugin` and `apps/docs` stay on 6.
- **Lefthook** installs the hooks on `bun install`: `pre-commit` formats and lints staged files, `commit-msg` removes AI co-author trailers and runs commitlint, `pre-push` runs `bun run check`. If `bun install` fails on `core.hooksPath`, the checkout still has husky: run `git config --unset core.hooksPath && bun install` once.

## Commands

- `bun run check`: the only gate. CI and the pre-push hook run it. It covers build, lint, typecheck, tests, docs snippets and packaging.
- `bun run lint:fix`, `bun run typecheck`, `bun run test`, `bun run build`: one part at a time. In a fresh clone, build first: `typecheck`, `test`, `docs` and `docs:generate` load `dist`.
- `bun run check:packaging`: needs a build. It packs each package as a release does, installs it with only what it declares, then loads every entry point in Node, and those of `codemod` in Bun.
- `bun run check:loc`: no source or test file over 500 lines. Split by responsibility, do not raise the cap.
- `bun run check:examples`, `bun run check:docs`: compile each JSDoc `@example`, and each `ts` block in `RECIPES.md`, against the source.
- `bun run docs`: the docs site, in dev mode. `bun run docs:generate` writes the API pages again after a public type or its JSDoc changes.
- One test file: `bun test packages/result/test/result.spec.ts`.
- `bun run bench` needs a build. `bun run bench:md` writes `packages/bench/RESULTS.md` again.

## Quality bar

- No `any` outside specs. No non-null assertion.
- No `@ts-expect-error` and no `as unknown as` without a comment that names the reason.
- Never skip a hook, and never weaken a test, a lint rule or a check to get green.
- No new runtime dependency without discussion.
- No `throw` in business logic. Wrap third-party throws at the boundary with `trySync` / `tryAsync`.
- No `Promise<Result<…>>` in a public signature: return `ResultAsync<T, E>`.
- No new export and no change to the published surface without an issue first.

## Commits

Conventional Commits, and the scope is required: a folder name in `packages/`, or `repo`, `deps`, `ci`, `docs`, `release`. Imperative subject, 50 characters or less. The body says why, when that is not obvious. No AI attribution, no emoji.

```
fix(codemod): handle dynamic import() expressions
```

## Tests

- **Runtime**: `bun:test`, `*.spec.ts` in `packages/<pkg>/test/`. Scripts keep their spec next to them.
- **Compile-time**: `ts-expect` (`expectType` + `TypeEqual`), in `test/types.spec.ts`. Every test file must be in the `include` of a `tsconfig.json`: `bun test` does not typecheck, so a file that is left out ships broken assertions.
- **Property-based** (`fast-check`): the default for laws, invariants and round trips. Reuse the arbitraries of the package (`test/helpers/arbitraries.ts`).
- **Table-style** (`it.each`): the default for closed, enumerable branches. One row per case, with a `label`.
- **Plain `it`**: one-off scenarios and regression tests.
- No mocks for our own functions: the library has no IO to stub.

## PRs

- One package per PR where possible. Behavior changes need tests.
- A change to the neverthrow shim extends [`neverthrow-conformance.spec.ts`](packages/result/test/neverthrow-conformance.spec.ts).
- A change to a published package needs a changeset: `bun run changeset`. If it needs no release, run `bunx changeset --empty`. The PR title does not matter to the release.
- While a package is `0.x`: `patch` for a fix or a feature, `minor` for a breaking change. A `minor` of `result` gives `maybe`, `codemod` and `docgen` a `patch`, because their range moves.
- The required check is "Typecheck, lint, test".

## Releases

- When a changeset that names a package reaches `main`, `release.yml` opens or updates the pull request "chore(release): version packages". An empty changeset waits for the next one. GitHub can hold CI on that pull request: approve the run by hand.
- When it merges, `release.yml` publishes every version that is not on npm, with OIDC and provenance, then makes the tags and the GitHub releases. It uses no npm token.
- If npm refuses a package, the release skips only the packages that need it, publishes and tags the rest, and fails. Correct the cause, then start the Release workflow by hand: it skips what is on npm.
- Publish the first version of a new package from a clean `main` with `bun run release`. Then add its trusted publisher on npmjs.com (workflow `release.yml`).

## Type + error model

The lib eats its own dogfood:

- `Result<T, E>` / `ResultAsync<T, E>` at every fallible boundary.
- `Maybe<T>` for expected absence (cache miss, optional relation, no match). Not for failure.
- Tagged unions, not class hierarchies — `{ readonly _tag: "Ok"; readonly value }` / `{ readonly _tag: "Err"; readonly error }`. `readonly` everywhere. Carriers are plain data (own enumerable `_tag` / `value` / `error`) with methods on a shared non-enumerable prototype, so `JSON.stringify` is unchanged. Build them with `ok` / `err` / `some` / `none`; never hand-write a literal. Plain data from `JSON.parse` / `structuredClone` / `postMessage` is lifted with `Result.from` / `Maybe.from`.
- `flatMap` is canonical. Class methods expose `.andThen` for neverthrow muscle memory.
- Module-function default; carriers also expose the transforms as methods. The `/fluent` subpaths are deprecated (removed in the next major). Every transform (`map`, `flatMap`, `match`, …) is **dual-form**: `map(r, fn)` data-first or `map(fn)(r)` curried.
- Subpath exports only — no deep `src/*` imports from consumers, no relative cross-package imports.

### Domain language

Use these terms; avoid the listed synonyms.

- **Railway-compliant building block** — primitive or helper that composes expected failures through `Result` / `ResultAsync` without throwing across the public boundary. _Avoid_: universal error wrapper, exception replacement.
- **Expected failure** — modeled failure callers inspect and handle as normal workflow. _Avoid_: defect, exception, absence.
- **Expected absence** — missing value that is normal and non-diagnostic. _Avoid_: failure, error.
- **Defect** — unexpected thrown exception or rejected promise from a boundary or programmer mistake. Converted into expected failures at explicit boundaries; not part of ordinary domain flow. _Avoid_: expected failure, validation error.

Worked example: parser on malformed input → `Result` with expected failure (caller needs diagnostic info). Cache miss → `Maybe` (expected absence). Third-party throw inside `JSON.parse` → defect until wrapped by `trySync` at the boundary.

## Agent skills

`packages/result/skills/` ships in `@onrails/result`: `result-composition` (dual-form transforms, `pipe`, `flow`) and `railway-do-notation` (the `Railway` builder). Change them with the API they describe. `check-skills.yml` validates them, and the [README](README.md#agent-skills) says how a consumer loads them.

# Contributing to onrails

Thanks for your interest. The repo is small; the rules are simple.

## Setup

Install the Bun version that `packageManager` in [`package.json`](./package.json) names (the minimum is 1.3.9), then:

```bash
bun install      # also installs the Lefthook git hooks
bun run check    # build, lint, typecheck, tests and packaging
```

`bun run check` is the only gate: CI and the pre-push hook run it too. `bun run lint:fix` corrects format and lint findings.

The library packages ship ESM and CommonJS builds for **Node ≥ 18**. `@onrails/codemod` ships its TypeScript source and needs **Bun ≥ 1.0**.

## Commit format

[Conventional Commits](https://www.conventionalcommits.org) with a **scope**: a folder name in `packages/`, or `repo`, `deps`, `ci`, `docs`, `release`. The commit-msg hook enforces it ([`commitlint.config.mjs`](./commitlint.config.mjs)).

```
feat(result): widen andThen to accept Result | ResultAsync returns
fix(codemod): handle dynamic import() expressions
docs(repo): add SECURITY.md
```

Do not add `Co-authored-by` footers for AI tools (Cursor, Copilot, Claude, etc.). The hook removes them if an IDE adds them.

## Pull requests

- One package per PR, ideally.
- Add or update tests for behavior changes.
- For shim/compat changes, add or extend a case in `packages/result/test/neverthrow-conformance.spec.ts`.
- Open an issue before large API changes. The published surface is small; please don't add new exports without a discussion.

## Releases

Releases are automated: see [AGENTS.md](./AGENTS.md#releases). Do not change package versions by hand.

`.release-please-manifest.json` and each `packages/*/package.json` version must match what is on npm. Close a stale release PR; the next push to `main` opens a fresh one.

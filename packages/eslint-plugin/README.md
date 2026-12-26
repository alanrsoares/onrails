# @onrails/eslint-plugin

ESLint rules for `@onrails/result` boundaries. Replaces the unmaintained `eslint-plugin-neverthrow`.

## Install

```bash
bun add -d @onrails/eslint-plugin
```

## Flat config

Requires ESLint 10.8 or later. The rules read TypeScript syntax, so TypeScript files need `@typescript-eslint/parser`.

Use the recommended preset, which turns every rule on as a warning:

```js
// eslint.config.js
import onrails from "@onrails/eslint-plugin";
import tsParser from "@typescript-eslint/parser";

export default [
  { files: ["**/*.ts", "**/*.tsx"], languageOptions: { parser: tsParser } },
  onrails.configs.recommended,
];
```

The preset registers the plugin as `@onrails/result`, so its rule ids look like `@onrails/result/no-promise-result`.

Or pick the rules and the prefix yourself:

```js
export default [
  {
    plugins: { "@onrails": onrails },
    rules: {
      "@onrails/no-promise-result": "warn",
      "@onrails/no-unsafe-unwrap": "warn",
      "@onrails/no-deprecated-synonyms": "warn",
      "@onrails/fluent-stays-local": "warn",
      "@onrails/carrier-sinks-need-from": "warn",
    },
  },
];
```

## Rules

| Rule                               | What it does                                                                                                                                                                                                                           |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@onrails/no-promise-result`       | Flags `Promise<Result<…>>` in source — public APIs should return `ResultAsync`. Editors offer the type change as a suggestion; `--fix` does not apply it, because the import and the function body have to change too                  |
| `@onrails/no-unsafe-unwrap`        | Flags `_unsafeUnwrap*` outside test files. For a library that needs a rejecting `Promise` (TanStack Query), use `rejectOnErr` from `@onrails/result/extra`, which is not flagged                                                       |
| `@onrails/no-deprecated-synonyms`  | Flags deprecated synonyms (`chain`, `fold`, `getOrElse`, `of`, …) and names the canonical one. Editors offer `.chain()` → `.flatMap()` as a suggestion                                                                                 |
| `@onrails/fluent-stays-local`      | Flags `FluentResult`/`FluentMaybe` escaping as a return type, an exported binding, a stored field, or a serialize/postMessage/cache argument                                                                                           |
| `@onrails/carrier-sinks-need-from` | Flags `JSON.parse` / `structuredClone` / `.json()` output typed as `Result` / `Maybe` without `Result.from` / `Maybe.from` (plain data has no methods). Editors offer the wrapper as a suggestion when the value is parsed on the spot |

## Caveats

- The `Result.from` / `Maybe.from` suggestion needs the carrier as a value import (not `import type`). Where `.json()` returns `unknown`, as in Bun and Node types, the wrapped value also needs a check or a cast to `ResultData` / `MaybeData`.
- Rules match syntax and names, not types. `Promise<Result<…>>` behind a type alias is not found, and a same-named function from another library (RxJS `of`, fp-ts `fold`) is flagged.
- Files with `.spec.` or `.test.` in their path are exempt from `no-unsafe-unwrap`.

## License

MIT

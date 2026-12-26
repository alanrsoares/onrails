# @onrails/maybe

Tagged `Maybe` for **expected absence** — cache miss, optional field, not-ready-yet. Not for failures (use `@onrails/result`).

## Install

```bash
bun add @onrails/maybe
```

## Usage

```ts
import { fromNullable } from "@onrails/maybe";

const name = fromNullable(db.get(id))
  .map((r) => r.name)
  .unwrapOr("guest");
```

## Iterables

`compact` and `compactMap` accept any `Iterable`. Lookups that can miss return `Maybe` instead of `T | undefined`:

| Function            | Returns                                                  |
| ------------------- | -------------------------------------------------------- |
| `head(items)`       | first element; pulls one element only                    |
| `last(items)`       | last element                                             |
| `at(items, index)`  | element at `index`; a negative index counts from the end |
| `find(items, pred)` | first match; a type-guard predicate narrows the result   |

`at` and `find` are dual-form: `find(items, pred)` or `find(pred)(items)`.

## Fallback and narrowing

`orElse` runs a fallback on `None`; `Some` passes through. `filter` turns a
`Some` that fails a predicate into `None`; a type-guard predicate narrows `T`.
Both are dual-form.

```ts
import { filter, orElse } from "@onrails/maybe";

orElse(fromCache(id), () => fromDisk(id)); // first lookup that hits
filter(fromNullable(user), (u): u is Admin => u.admin); // Maybe<Admin>
```

## Side effects

`tap` runs an effect on the `Some` value, `tapNone` on absence — both pass the
`Maybe` through unchanged. Mirrors `tap`/`tapErr` from `@onrails/result`. Dual-form.

```ts
import { fromNullable, tap, tapNone } from "@onrails/maybe";

const row = fromNullable(db.get(id));

tap(row, (r) => log.debug("hit", r.id)); // runs on Some, returns row
tapNone(row, () => metrics.miss()); // runs on None, returns row
```

## Result boundary

```ts
import { nullableToResult } from "@onrails/maybe/interop";

const user = nullableToResult(row, () => ({ kind: "not_found" as const }));
```

## Prototype carriers

`some()` / `none()` return carriers with `map`, `flatMap` / `andThen`, `match`, `unwrapOr`, `tap`, `tapNone`, `orElse` and `filter` on a non-enumerable prototype; `JSON.stringify` output is unchanged. Data that went through `JSON.parse`, `structuredClone`, spread or `postMessage` is plain: lift it with `Maybe.from` (`MaybeData<T>` is its input). Hand-written `{ _tag: "Some", value }` literals are no longer `Maybe`; run `onrails-codemod <dir> --literals`. See the Redux / immer notes in [@onrails/result](../result/README.md#breaking-changes).

## Subpaths

| Path                     | Contents                                                                      |
| ------------------------ | ----------------------------------------------------------------------------- |
| `@onrails/maybe`         | Core                                                                          |
| `@onrails/maybe/fluent`  | `fluent(maybe)` (deprecated: use carrier methods; `onrails-codemod --fluent`) |
| `@onrails/maybe/interop` | `toResult`, `fromResult`, `nullableToResult`, `NoneError`                     |

See [DESIGN.md](./DESIGN.md).

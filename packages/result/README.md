# @onrails/result

Tagged `Result` / `ResultAsync` for railway-oriented TypeScript. Pure tagged unions, neverthrow-shaped compat shim, FL-friendly.

<p align="center"><img src="https://raw.githubusercontent.com/alanrsoares/onrails/main/apps/docs/public/illustrations/railway.svg" width="720" alt="Two tracks. Ok values pass every step; flatMap can divert to Err, which skips the Ok steps until recover switches back."></p>

## Install

```bash
bun add @onrails/result
```

## Quick start (value-first — best inference)

```ts
import { fromThrowable, map, trySync } from "@onrails/result";

// Run it now — the sync mirror of `tryAsync`.
const parsed = trySync(() => JSON.parse(raw)); // Result<unknown, Error>

// Or lift the throwing function once and reuse it.
const parse = fromThrowable(JSON.parse, (e) => ({ kind: "parse" as const, message: String(e) }));

const version = map(parse('{"v":1}'), (data) => data.v);
```

For worked examples of multi-step pipelines, parser builders, validator ladders, and parallel sub-workflows see [RECIPES.md](./RECIPES.md).

## The default path

Two forms cover almost everything. Learn these; treat the rest of this README as reference for the cases they do not fit.

| Sync  | data-first module functions — `flatMap(r, fn)`, `map`, `match` |
| ----- | -------------------------------------------------------------- |
| Async | `ResultAsync` dot-chaining — `ra.flatMap(fn).map(fn).match(…)` |

```ts
// sync
const name = match(
  flatMap(parseConfig(raw), (cfg) => (cfg.name ? ok(cfg.name) : err({ kind: "missing" }))),
  (n) => n,
  (e) => `<${e.kind}>`,
);

// async — `.flatMap` also accepts a plain sync `Result`, so no manual lifting
const count = await loadUser(id)
  .flatMap(loadOrders)
  .map((os) => os.length)
  .unwrapOr(0);
```

Data-first gives the best inference, and `ResultAsync.flatMap` takes either carrier, so mixed sync/async chains need no lift step.

<p align="center"><img src="https://raw.githubusercontent.com/alanrsoares/onrails/main/apps/docs/public/illustrations/operators.svg" width="736" alt="map and flatMap act on the Ok track, and flatMap can switch to Err. mapErr and recover act on the Err track, and recover can switch back to Ok."></p>

## Other syntaxes (opt-in)

Same operations, different shape. Reach for one only when it removes real nesting or naming pain — none of them unlock behavior the default path lacks.

| Shape                                | Reach for                                                             |
| ------------------------------------ | --------------------------------------------------------------------- |
| Long sync chain, value-first         | `pipe(r, map(...), flatMap(...), ...)`                                |
| Long async chain, value-first        | `pipe(ra, RA.map(...), RA.flatMap(...))` from `@onrails/result/async` |
| Long sync chain, dot-style preferred | methods on the carrier: `r.map(...).flatMap(...)`                     |
| Reusable composed function           | `flow(...)` from `@onrails/result/pipe`                               |
| Several named sync/async steps       | `Railway.*` builder from `@onrails/result/railway`                    |
| Linear sync with early-return feel   | `tryGen` + `$` from `@onrails/result/try-gen`                         |

Every transform is dual-form: data-first `flatMap(r, fn)` or curried `flatMap(fn)(r)` for `pipe` / `flow`.

## Boundaries and collections

These are not alternative syntaxes — they are the entry points into the railway.

| Shape                                                  | Reach for                                                                                                                                                |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Independent validations, accumulated failures          | `validateAll` / `validateTuple` from `@onrails/result`                                                                                                   |
| Async steps in turn, keep going on `Err`               | `traverseSeq` / `foldSeq` (sync or async iterables; see [RECIPES.md §15](./RECIPES.md#15-one-step-at-a-time-keep-going-on-failure-traverseseq--foldseq)) |
| Hand-off to a library that needs a rejecting `Promise` | `rejectOnErr` from `@onrails/result/extra`                                                                                                               |
| Sync → async lift, keep error type                     | `fromResult`, `asyncAfter` (do **not** use `fromAsync` here)                                                                                             |
| `Promise<Result<…>>` boundary lift                     | `fromAsync` / `tryAsync`                                                                                                                                 |
| Throwing sync call, run it now                         | `trySync(() => f())` — mirrors `tryAsync(() => promise)`                                                                                                 |
| Throwing sync function, reusable                       | `fromThrowable(f, onThrow)` — neverthrow's `Result.fromThrowable`                                                                                        |

`combine`, `validateAll` and `allOk` accept any `Iterable` (generators, `Set`, `Map` iterators), not only arrays.

Rule of thumb: pick the smallest tool that removes nesting. Reach for `Railway` only when named context replaces positional tuple plumbing.

## Sync → async boundaries

Use `fromResult` when a sync `Result` needs to enter a `ResultAsync` pipeline without widening the error channel:

```ts
import { fromResult, ok, type Result } from "@onrails/result";

const parsed: Result<number, "parse"> = ok(1);
const asyncParsed = fromResult(parsed);
// ResultAsync<number, "parse"> — no UnexpectedError widening
```

Use `asyncAfter` for the common "validate synchronously, then run async IO" shape:

```ts
import { asyncAfter, tryAsync, trySync } from "@onrails/result";

return asyncAfter(
  trySync(() => ArtifactSchema.parse(artifact), toError),
  (validated) =>
    tryAsync(
      getDb()
        .insert(artifacts)
        .values(validated)
        .then(() => undefined),
    ),
);
```

Use `tryAsync` for Promise boundaries with default `Error` normalization, or pass a custom rejection mapper:

```ts
const body = tryAsync(fetch(url).then((res) => res.text()));

const status = tryAsync(fetch(url), (error) => ({
  kind: "network" as const,
  message: String(error),
}));
```

Pass a function instead of a promise when the call can throw before it returns its promise (a bad argument, a getter, a non-`async` function that validates first). `tryAsync` calls it at once, and a sync throw goes through the same `onReject` as a rejection:

```ts
const plain = tryAsync(() => crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, key, data));
```

## Tagged error style

Prefer **tagged objects**, not bare `extends Error` classes — TS collapses structurally identical errors ([#652](https://github.com/supermacro/neverthrow/issues/652)).

```ts
type BotError = { kind: "not_found"; id: string } | { kind: "network"; message: string };
```

Helpers: `@onrails/result/extra` — `hasKind`, `mapErrKind`, `declareErrors`, `UnionErrors`, `AccumulateErrors`, and `rejectOnErr` (hand-off to libraries that expect a rejecting `Promise`, such as TanStack Query; see [RECIPES.md §14](./RECIPES.md#14-hand-off-to-tanstack-query-rejecting-promise)).

### Literals stay narrow

`ok` and `err` lock an inline literal instead of widening it, so a tagged error keeps its `kind` without `as const`:

```ts
err({ kind: "not_found", id }); // Result<never, { readonly kind: "not_found"; readonly id: string }>
ok("ready"); // Result<"ready", never>
```

Locking is inference-only — a value that already has a type is left alone (`ok(name)` where `name: string` is still `Result<string, never>`), and an array literal payload stays assignable to a mutable array at every depth (`ok([1, 2])` satisfies `Result<number[], E>`).

Generic code needs no type arguments — an unresolved `T` passes through unchanged, whatever its constraint:

```ts
const lift = <T, E>(value: T): Result<T, E> => ok(value);
const toAsync = <T, E>(r: Result<T, E>): ResultAsync<T, E> =>
  isErr(r) ? errAsync(r.error) : okAsync(r.value);
```

Passing **both** type arguments (`ok<T, E>(value)`) opts out of locking.

Array-literal locking needs TypeScript ≥ 5.3. Older compilers widen array literals (`ok([1, 2])` is `Result<number[], never>`) and lock every other literal as usual.

### Naming the error channel

One explicit type argument on `err` names the **error**:

```ts
type AppError = { kind: "parse" } | { kind: "io" };

err<AppError>({ kind: "io" }); // Result<never, AppError>
err<number, AppError>({ kind: "io" }); // Result<number, AppError> — neverthrow's T, E order
```

The two-argument form keeps neverthrow's order. `errAsync` / `ResultAsync.err` behave the same way.

## Async interop — `fromAsync`

Lift `async` handlers that return `Result` without leaking `Promise<Result<…>>`:

```ts
import { fromAsync, ok, err } from "@onrails/result";

async function getItem(): Promise<Result<{ id: string }, HttpError>> {
  if (!user) return err({ kind: "unauthorized" });
  return ok({ id: "x" });
}

// Public API: ResultAsync only
export const getItemAsync = fromAsync(getItem);
```

## Awaitable `ResultAsync`

`ResultAsync` is thenable — `await ra` resolves to a bare tagged-union `Result<T, E>`. Narrow with `isOk(r)` / `isErr(r)` (type predicates) to read `.value` / `.error`.

```ts
const r = await getItemAsync();
if (isOk(r)) console.log(r.value.id);
else console.error(r.error);
```

## Match and unwrap helpers

`match` is the canonical positional fold. If a file imports `match` from `@onrails/pattern` or `ts-pattern`, resolve the collision by using namespace imports:

```ts
import * as R from "@onrails/result";
import { match } from "ts-pattern";

R.match(result, onOk, onErr);
```

For an object-form, self-labelling fold, use `matchTag` from [`@onrails/pattern`](../pattern/README.md) — it dispatches on `_tag` and requires one branch per tag, so the branches read as names instead of argument positions:

```ts
import { matchTag } from "@onrails/pattern";

const label = (r: Result<number, string>) =>
  matchTag(r, {
    Ok: (v) => `ok:${v.value}`, // v: Ok<number>  — the member, not the payload
    Err: (e) => `err:${e.error}`, // e: Err<string>
  });
```

Note the difference: `match` hands each branch the _payload_, `matchTag` hands it the narrowed _member_.

`unwrapOk` and `unwrapErr` are test/assertion helpers. Prefer `match`, `isOk`, or `isErr` in production control flow.

```ts
import { unwrapOk } from "@onrails/result";

expect(unwrapOk(parseConfig(raw))).toEqual(expected);
```

## `tryGen` — sync `?`

For short linear sync code. The block is a generator that receives `$`; each
`yield* $(r)` unwraps `Ok` or short-circuits, and adds its error type to `E`:

```ts
import { ok, tryGen } from "@onrails/result";

const out = tryGen(function* ($) {
  const a = yield* $(parseA());
  const b = yield* $(parseB());
  return ok(a + b);
});
// Result<number, AError | BError>
```

The older arrow form, `tryGen(() => { const a = $(parseA()); ... })` with the
imported `$`, still works. It infers `E` only from the values you `return`, so
annotate its return type.

Use `ResultAsync.combineTuple` (or `ResultAsync.combineTupleParallel` when branches should overlap) when combining heterogeneous async results and destructuring the result:

```ts
import { ResultAsync } from "@onrails/result";

const dto = ResultAsync.combineTuple([loadSettings(), loadModelCatalog()]).map(
  ([settings, catalog]) => buildDto(settings, catalog),
);
```

When TS only infers the first error in a generator-style flow, use `declareErrors<E1 | E2>()` from `/extra`.

## Async pipelines — `@onrails/result/async`

`ResultAsync` is a class, so dot-chaining is always available and stays the shortest form for a one-off chain. When you want the sync side's _other_ two syntaxes on the async carrier — value-first `pipe`, or point-free `flow` — import the data-last twins as a namespace:

```ts
import * as RA from "@onrails/result/async";
import { pipe } from "@onrails/result";
import { flow } from "@onrails/result/pipe";

// value-first
pipe(
  loadUser(id),
  RA.flatMap(loadOrders),
  RA.map((os) => os.length),
);
// ResultAsync<number, NotFound | DbError>

// reusable point-free pipeline — no value yet
const orderCount = flow(
  loadUser,
  RA.flatMap(loadOrders),
  RA.map((os) => os.length),
);
```

Every `ResultAsync` method has a twin here — `map`, `mapErr`, `bimap`, `flatMap`, `recover`, `tap`, `tapErr`, `match`, `unwrapOr` — each in both data-first and curried form. The terminals (`match`, `unwrapOr`) resolve to a plain `Promise`, ending the pipeline.

## `Railway` — named service workflows

Use `Railway` from `@onrails/result/railway` when a service workflow has several named sync/async steps and would otherwise need manual context-carrying objects:

```ts
import { Railway } from "@onrails/result/railway";

const summary = Railway.fromSync("profileId", () => ProfileIdSchema.parse(id), toError)
  .fromPromise("row", ({ profileId }) => loadProfileRowById(profileId), toError)
  .require("profile", "row", ({ profileId }) => new Error(`Profile not found: ${profileId}`))
  .derive("normalized", ({ profile }) => normalizeProfile(profile))
  .fromResult("stats", ({ normalized }) => enrichProfileStats(normalized))
  .parallel({
    recentArtifacts: ({ normalized }) => loadRecentArtifacts(normalized.id),
    jobMetrics: ({ normalized }) => loadJobMetrics(normalized.id),
  })
  .select(toProfileSummary);
```

Sync-only workflows return `Result<T, E>`. The first `fromPromise`, `fromAsync`, or `parallel` step upgrades the output to `ResultAsync<T, E>`.

Step keys must be unique. Reusing one is a compile error naming the offending key — previously it overwrote at runtime while the type silently collapsed to `never`:

```ts
Railway.empty()
  .derive("x", () => 1)
  .derive("x", () => "two"); // ✗ key "x" already exists in the workflow context
```

Use lower-level helpers (`asyncAfter`, `fromResult`, `flatMap`) for one or two steps where a builder would add ceremony.

To share steps across workflows, extract plain functions of the context and plug them in via `.fromResult` / `.fromAsync`:

```ts
const loadProfileRow = ({ profileId }: { profileId: string }) =>
  tryAsync(loadProfileRowById(profileId), toError);

const summary = Railway.fromSync("profileId", () => ProfileIdSchema.parse(id), toError)
  .fromAsync("row", loadProfileRow)
  .require("profile", "row", ({ profileId }) => new Error(`Profile not found: ${profileId}`))
  .select(({ profile }) => toProfileSummary(profile));
```

## Pipe

`pipe` and `flow` both live in `@onrails/result/pipe`; `pipe` is also re-exported from the package root.

```ts
import { pipe } from "@onrails/result";
import { flow } from "@onrails/result/pipe";

// Value-first variadic pipe — threads a starting value through unary steps.
const name = pipe(
  parseConfig(raw),
  map((cfg) => cfg.user),
  flatMap((u) => (u.name ? ok(u.name) : err({ kind: "missing" }))),
  recover((e) => (e.kind === "missing" ? ok<string>("anon") : err(e))), // ok<string>: a bare ok("anon") locks the literal
  tap(log),
);

// Variadic point-free composition — define a reusable pipeline.
const parseUserName = flow(
  parseConfig,
  map((cfg) => cfg.user),
  flatMap((u) => (u.name ? ok(u.name) : err({ kind: "missing" }))),
);
parseUserName(raw);
```

Both cap at **12 steps**. That cap is deliberate: a single recursive variadic signature would remove it, but it cannot give each step a contextual type from the previous step's output, so lambda parameters degrade to `unknown` (`map((cfg) => cfg.user)` stops inferring). Longer chains nest — `pipe(pipe(v, ...), ...)` — or factor a segment into a named `flow`.

## ESLint

`@onrails/eslint-plugin` — warns on `Promise<Result<…>>` and `_unsafeUnwrap*`.

## Breaking changes

### Carriers have methods; plain data needs `Result.from`

`ok` / `err` (and `some` / `none` in `@onrails/maybe`) now return carriers with `map`, `mapErr`, `flatMap` / `andThen`, `recover`, `tap`, `tapErr`, `match` and `unwrapOr` on a non-enumerable prototype, so `ok(2).map(f).flatMap(g)` works with no wrapper. `_tag` and `value` / `error` are still the only own keys, and `JSON.stringify` output is byte-identical. The module functions (`map(r, f)`, `map(f)(r)`) are unchanged.

| Before                                              | After                                            |
| --------------------------------------------------- | ------------------------------------------------ |
| `{ _tag: "Ok", value: x }`                          | `ok(x)` — run `onrails-codemod <dir> --literals` |
| `{ _tag: "Err", error: e }`                         | `err(e)`                                         |
| `{ _tag: "Some", value: x }` / `{ _tag: "None" }`   | `some(x)` / `none()`                             |
| `JSON.parse(raw) as Result<T, E>`                   | `Result.from<T, E>(JSON.parse(raw))`             |
| `structuredClone(r)` used as a `Result`             | `Result.from(structuredClone(r))`                |
| `if (isErr(r)) return r;` returning a different `T` | `if (isErr(r)) return err(r.error);`             |

`JSON.parse`, `structuredClone`, object spread, `postMessage` and IndexedDB hand back plain data without the methods, while the type still claims them. `Result.from` (and `Maybe.from`) lift it back; `ResultData<T, E>` / `MaybeData<T>` name the plain shape. `@onrails/eslint-plugin` and `@onrails/biome-plugin` ship `carrier-sinks-need-from` to flag the cast forms.

**Redux Toolkit.** Carriers are not plain objects (their prototype is not `Object.prototype`), so the serializability middleware warns on them in actions and state. Keep `ResultData` / `MaybeData` in the store and call `Result.from` / `Maybe.from` in selectors,. Both are cheap: `from` is one allocation.

**immer.** `produce` only drafts plain objects and arrays, so a carrier inside state is treated as an opaque value: replace it wholesale (`draft.user = ok(next)`), do not mutate through it. Carriers are never mutated by the library, so sharing them across drafts is safe.

### `ok` / `err` lock inline literals

Inline literals no longer widen: `ok("a")` is `Result<"a", never>` and `err({ kind: "io" })` carries `{ readonly kind: "io" }`. Annotated values and generic type parameters are unaffected. One call shape needs a change:

```ts
// a type-level assertion that expected the widened type
expectType<TypeEqual<typeof ok(1), Result<number, never>>>(true);  // before
expectType<TypeEqual<typeof value, Result<1, never>>>(true);       // after
```

### One type argument on `err` now names the error

`err<AppError>(e)` used to set the _`Ok`_ parameter and leave the error at `unknown`. It now returns `Result<never, AppError>`. Call sites that meant the old reading fail to compile; use `err<AppError, unknown>(e)` to restore it, or drop the argument and let inference lock the literal. The compat shim (`@onrails/result/compat/neverthrow`) is unchanged.

### `trySync` is now eager; the lazy form is `fromThrowable`

`trySync` used to lift a throwing _function_ and return a wrapper, while
`tryAsync` took a _value_ and ran immediately — same prefix, opposite contract.
The two now agree, and the lifting form takes neverthrow's own name.

```ts
// before
const parse = trySync(JSON.parse, toErr);
parse(raw);
trySync(() => Schema.parse(input), toErr)(); // note the trailing ()

// after
const parse = fromThrowable(JSON.parse, toErr);
parse(raw);
trySync(() => Schema.parse(input), toErr); // runs now, returns Result
trySync(() => Schema.parse(input)); // Result<T, Error> — onThrow optional
```

Mechanical migration: rename `trySync` → `fromThrowable` everywhere, then drop
the trailing `()` on any call site that immediately invoked the wrapper.

## Migration from neverthrow

See [@onrails/codemod](../codemod/README.md) for the automated codemod, and the **Compat surface** notes below.

### Compat surface

```ts
import { ResultAsync, Result, ok, err, okAsync, errAsync } from "@onrails/result/compat/neverthrow";
```

- `Result` / `ResultAsync` are class-shaped (`CompatResult` / `CompatResultAsync`).
- `await ra` resolves to a `CompatResult<T, E>` (thenable), so `.isOk()`, `.value`, `.error`, `.match()`, `.unwrapOr()` all work without an extra `.resolve()` call.
- `andThen` / `chain` / `flatMap` / `orElse` accept any of `CompatResultAsync` / `ResultAsync` / `CompatResult` / tagged `Result` returns and union the error type.
- Supported: every public member of neverthrow 8.x. `bun test` diffs the shim's surface against the real package (`test/neverthrow-diff.spec.ts`), so a new neverthrow member fails CI until it is covered.
- Guards: `isOk()` / `isErr()` are type guards; `.value` / `.error` are visible only after narrowing, as in neverthrow. The `else` branch of an `isOk()` check is not narrowed to the error side (the shim is one class, not an `Ok | Err` union) — use `match` or `isErr()`.
- `Ok` / `Err` support `new` and `instanceof`; `safeTry` accepts sync and async generators using `.safeUnwrap()`.

#### Compat name to core name

| neverthrow / compat                       | core (`@onrails/result`)                      | Notes                                                                                                      |
| ----------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `r.map(f)` / `r.mapErr(f)`                | `map(r, f)` / `mapErr(r, f)`                  | same                                                                                                       |
| `r.andThen(f)` / `chain` / `flatMap`      | `flatMap(r, f)`                               | `flatMap` is canonical                                                                                     |
| `r.orElse(f)`                             | `recover(r, f)`                               |                                                                                                            |
| `r.andTee(f)` / `r.orTee(f)`              | `tap(r, f)` / `tapErr(r, f)`                  | `tap` takes a pure side effect; compat also swallows a throwing callback, core does not                    |
| `r.andThrough(f)`                         | `flatMap(r, (v) => map(f(v), () => v))`       | keeps the original `Ok` value, surfaces the callback's `Err`                                               |
| `r.asyncMap(f)`                           | `asyncAfter(r, (v) => fromSafePromise(f(v)))` | `f` returns a `Promise`; compat calls `f` at once, core calls it when the result is resolved               |
| `r.match(ok, err)`                        | `match(r, ok, err)`                           |                                                                                                            |
| `r.unwrapOr(d)`                           | `unwrapOr(r, d)`                              |                                                                                                            |
| `r._unsafeUnwrap()`                       | `unwrapOk(r)`                                 | assertion tier                                                                                             |
| `Result.fromThrowable(f, h)`              | `fromThrowable(f, h)`                         |                                                                                                            |
| `Result.combine` / `combineWithAllErrors` | `combineTuple` / `validateTuple`              |                                                                                                            |
| `safeTry(function* () { ... })`           | `tryGen(function* ($) { ... })`               | `yield* r.safeUnwrap()` becomes `yield* $(r)`; `tryGen` is sync, use `ResultAsync` chains for async bodies |
| `ok(1) instanceof Ok`                     | `isOk(r)`                                     |                                                                                                            |

- Treat the compat surface as a migration step, not the destination — once a package migrates, switch its imports to `@onrails/result`.

## Subpaths

| Path                                | Contents                                                                 |
| ----------------------------------- | ------------------------------------------------------------------------ |
| `@onrails/result`                   | Core + interop exports                                                   |
| `@onrails/result/async`             | Data-last twins of the `ResultAsync` methods (for `pipe` / `flow`)       |
| `@onrails/result/fluent`            | `fluent()` (deprecated: use carrier methods; `onrails-codemod --fluent`) |
| `@onrails/result/extra`             | Error-type utilities, `rejectOnErr`                                      |
| `@onrails/result/pipe`              | `pipe` (value-first) and `flow` (point-free), up to 12 steps             |
| `@onrails/result/railway`           | `Railway` named-context workflow builder                                 |
| `@onrails/result/try-gen`           | `tryGen`, `yieldResult`, `$`                                             |
| `@onrails/result/compat/neverthrow` | Migration shim                                                           |

## Benchmarks

Runtime + fair import-graph size vs `neverthrow`: see [`../bench/RESULTS.md`](../bench/RESULTS.md). Regenerated with `bun run bench:md` from the repo root.

See [DESIGN.md](./DESIGN.md).

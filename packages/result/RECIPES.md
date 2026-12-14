# Recipes — point-free composition

A cookbook of functional composition patterns built on `@onrails/result` + `@onrails/maybe`. Every transform in the core API is **dual-form** — call it data-first for one-shots, or data-last (curried) for point-free pipelines:

```ts
import { map, type Result } from "@onrails/result";

declare const result: Result<number, string>;
declare const fn: (n: number) => string;

map(result, fn);   // data-first — best inference for one-shot calls
map(fn)(result);   // curried, data-last — feeds `pipe(...)` and `flow(...)`
```

`pipe(value, ...fns)` is variadic value-first composition. `flow(...fns)` is the same thing for **defining** a reusable composed function. Both consume the curried (data-last) overload.

See [README.md](./README.md) for the API reference and decision tree.

## Composition Guidelines (The Four Tiers)

To keep codebases readable and consistent, follow the four-tier decision guideline when choosing how to compose operations. Use the simplest pattern that fits your workflow:

| Tier | Use Case | Recommended Pattern |
| ---- | -------- | ------------------- |
| **1** | 1–2 steps, linear | direct data-first calls or method chains |
| **2** | 3+ steps, linear | `pipe` or `flow` |
| **3** | branchy, value reused | `tryGen` escape hatch |
| **4** | 4+ named steps, mixed IO | `Railway` builder |

`/fluent` is documented as app-edge sugar only — never in library or service internals.

### Tier 1: 1–2 steps, linear (Direct data-first call or method chain)

```ts
import { map, type Result } from "@onrails/result";

declare const rawResult: Result<string, Error>;
declare const normalize: (raw: string) => string;

const normalized = map(rawResult, normalize);
```

### Tier 2: 3+ steps, linear (pipe / flow)

```ts
import { flow, map, flatMap, recover, type Result } from "@onrails/result";

type Input = { name: string };
declare const parseRaw: (raw: string) => Result<string, Error>;
declare const normalize: (raw: string) => string;
declare const validate: (s: string) => Result<Input, "invalid">;
declare const fallback: (e: Error | "invalid") => Result<Input, never>;

// Start from a step with a concrete input: a generic curried first step
// (`map(normalize)`) leaves the error type with nothing to infer from.
const process = flow(
  parseRaw,
  map(normalize),
  flatMap(validate),
  recover(fallback)
);
```

### Tier 3: Branchy, value reused (tryGen)

```ts
import { tryGen } from "@onrails/result/try-gen";
import { ok, err, type Result } from "@onrails/result";

type User = { id: string; isAdmin: boolean };
type Post = { id: string; authorId: string };
declare const req: { headers: Record<string, string> };
declare const postId: string;
type AuthError = { kind: "unauthenticated" };
type NotFound = { kind: "not_found" };
type Unauthorized = { kind: "unauthorized" };
declare const authenticate: (r: typeof req) => Result<User, AuthError>;
declare const fetchPost: (id: string) => Result<Post, NotFound>;

// Each `yield* $(...)` adds its error type: E = AuthError | NotFound | Unauthorized.
const stepResult = tryGen(function* ($) {
  const user = yield* $(authenticate(req));
  const post = yield* $(fetchPost(postId));
  if (post.authorId !== user.id && !user.isAdmin) {
    return err<Post, Unauthorized>({ kind: "unauthorized" });
  }
  return ok(post);
});
```

### Tier 4: 4+ named steps, mixed IO (Railway context builder)

```ts
import { Railway } from "@onrails/result/railway";

type ProfileRow = { id: string; name: string };
declare const raw: unknown;
declare const IdSchema: { parse: (x: unknown) => string };
declare const db: { profiles: { find: (id: string) => Promise<ProfileRow | null> } };
declare const toError: (e: unknown) => Error;
declare const normalizeProfile: (p: ProfileRow) => { id: string; displayName: string };

const workflow = Railway
  .fromSync("id", () => IdSchema.parse(raw), toError)
  .fromPromise("row", ({ id }) => db.profiles.find(id), toError)
  .require("profile", "row", ({ id }) => ({ kind: "not_found" as const, id }))
  .derive("normalized", ({ profile }) => normalizeProfile(profile))
  .select(({ normalized }) => normalized);
```

---

## 1. Reusable parser builder via `flow`

Define a parser factory once, instantiate per schema.

```ts
import { flow } from "@onrails/result/pipe";
import { flatMap, fromThrowable, type Result } from "@onrails/result";

type ParseError = { kind: "parse"; message: string };
type SchemaError = { kind: "schema"; field: string };
type User = { id: string };
type Order = { id: string; total: number };
declare const UserSchema: { parse: (x: unknown) => User };
declare const OrderSchema: { parse: (x: unknown) => Order };

const parseJsonWith = <T>(schema: { parse: (x: unknown) => T }) =>
  flow(
    fromThrowable(JSON.parse, (e): ParseError => ({ kind: "parse", message: String(e) })),
    flatMap(
      fromThrowable(schema.parse, (e): SchemaError => ({ kind: "schema", field: String(e) })),
    ),
  );

const parseUser = parseJsonWith(UserSchema);
const parseOrder = parseJsonWith(OrderSchema);
// parseUser(raw): Result<User, ParseError | SchemaError>
```

Why point-free: the parser's *input* never appears in the definition. Reuse the factory across every schema without binding the data shape.

---

## 2. ETL pipeline: parse → validate → enrich → persist

A typical service-layer flow chains sync validation with async IO.

```ts
import { asyncAfter, err, flatMap, flow, mapErr, ok, tap, tryAsync, type Result } from "@onrails/result";

type DbError = { kind: "db"; cause: unknown };
type User = { id: string; active: boolean; cart: string[] };
type OrderRow = { id: string; userId: string };
declare const parseUser: (raw: string) => Result<User, { kind: "parse" }>;
declare const log: { info: (entry: object) => void };
declare const db: { orders: { insert: (row: { userId: string; items: string[] }) => Promise<OrderRow> } };

const saveOrder = flow(
  parseUser,                                                              // Result<User, { kind: "parse" }>
  flatMap((u) => (u.active ? ok(u) : err({ kind: "inactive" }))),
  mapErr((e) => ({ kind: "input" as const, cause: e })),
  tap((u) => log.info({ msg: "validated", userId: u.id })),
  asyncAfter((u) =>
    tryAsync(
      db.orders.insert({ userId: u.id, items: u.cart }),
      (e): DbError => ({ kind: "db", cause: e }),
    ),
  ),
);
// (raw: string) => ResultAsync<OrderRow, { kind: "input"; cause: ... } | DbError>
```

`asyncAfter` is dual-form like the rest of the core API: the data-last call `asyncAfter((u) => ...)` is the sync→async bridge that drops straight into `flow`. The final step stays point-free — `flow` feeds the upstream `Result` into the curried bridge automatically.

---

## 3. Tagged-error unification across sources

Three call sites return three error shapes. Tag each one where it is called, with `mapErr` inside a small `flow`; the composed pipeline then carries one app-level union and no step inspects another step's errors.

```ts
import { flatMap, flow, mapErr, type Result } from "@onrails/result";

type AppError =
  | { kind: "auth";   reason: string }
  | { kind: "http";   status: number }
  | { kind: "decode"; field: string };

type Session = { userId: string };
type Profile = { name: string };
type DTO = { displayName: string };
declare const verifyToken: (token: string) => Result<Session, "expired" | "bad_sig">;
declare const fetchProfileSync: (s: Session) => Result<Profile, { status: number }>;
declare const decodeProfile: (p: Profile) => Result<DTO, { field: string }>;

const authenticate = flow(verifyToken, mapErr((reason): AppError => ({ kind: "auth", reason })));
const fetchProfile = flow(fetchProfileSync, mapErr(({ status }): AppError => ({ kind: "http", status })));
const decode = flow(decodeProfile, mapErr(({ field }): AppError => ({ kind: "decode", field })));

const loadDashboard = flow(authenticate, flatMap(fetchProfile), flatMap(decode));
// (token: string) => Result<DTO, AppError>
```

Each adapter knows only its own source's error shape, so adding a fourth source never touches the other three.

---

## 4. Maybe → Result railway crossing

When "missing" becomes a domain failure at a specific boundary.

```ts
import { find } from "@onrails/maybe";
import { nullableToResult, toResult } from "@onrails/maybe/interop";

type RowMissing = { kind: "not_found"; id: string };
type User = { id: string; name: string };
type Order = { id: string; total: number };
declare const users: readonly User[];
declare const orderCache: Map<string, Order>;

// Already holding a Maybe: cross with `toResult`.
const requireUser = (id: string) =>
  toResult(find(users, (u) => u.id === id), (): RowMissing => ({ kind: "not_found", id }));
// (id: string) => Result<User, RowMissing>

// Holding a nullable: `nullableToResult` skips the Maybe hop.
const requireOrder = (id: string) =>
  nullableToResult(orderCache.get(id), (): RowMissing => ({ kind: "not_found", id }));
// (id: string) => Result<Order, RowMissing>
```

`Maybe` models expected absence; `toResult` is the explicit boundary where absence converts to a typed domain failure.

---

## 5. Parallel sub-workflows + downstream merge

Three independent async loads overlap in wall-clock time; downstream `.map` reshapes the tuple.

<p align="center"><img src="../../apps/docs/public/illustrations/sequential-vs-parallel.svg" width="680" alt="For deferred loads, combineTuple runs three loads one after another. combineTupleParallel runs them at the same time and finishes when the longest one does."></p>

```ts
import { ResultAsync } from "@onrails/result";

type ProfileError = { kind: "profile"; cause: unknown };
type MetricsError = { kind: "metrics"; cause: unknown };
type Profile = { name: string };
type Metrics = { score: number };
type Flags = { enabled: string[] };
type Summary = { userId: string; name: string; score: number; features: string[] };
declare const loadProfile: (id: string) => ResultAsync<Profile, ProfileError>;
declare const loadRecentMetrics: (id: string) => ResultAsync<Metrics, MetricsError>;
declare const loadFeatureFlags: (id: string) => ResultAsync<Flags, never>;

const buildSummary = (userId: string) =>
  ResultAsync.combineTupleParallel([
    loadProfile(userId),                                                  // ResultAsync<Profile, ProfileError>
    loadRecentMetrics(userId),                                            // ResultAsync<Metrics, MetricsError>
    loadFeatureFlags(userId),                                             // ResultAsync<Flags,   never>
  ]).map(([profile, metrics, flags]): Summary => ({
    userId,
    name: profile.name,
    score: metrics.score,
    features: flags.enabled,
  }));
// ResultAsync<Summary, ProfileError | MetricsError>
```

`ResultAsync.combineTupleParallel` preserves tuple positions, so destructuring stays type-safe. Use static `ResultAsync.combineTuple` with `ResultAsync.defer` loads if branches must run left-to-right. A load built with `fromPromise` starts when it is called, so it overlaps under either combinator.

---

## 6. Reusable validator ladder via `flow` + `mapErr`

Compose validators data-last; a final `mapErr` re-tags the error kinds callers should see.

```ts
import { flow } from "@onrails/result/pipe";
import { err, flatMap, mapErr, ok, type Result } from "@onrails/result";

type LengthError = { kind: "len"; min: number };
type CharsError  = { kind: "chars"; bad: string };
type TooShortError = { kind: "too_short"; min: number };

const requireMin = (min: number) => (s: string): Result<string, LengthError> =>
  s.length >= min ? ok(s) : err({ kind: "len", min });

const requireAscii = (s: string): Result<string, CharsError> =>
  /^[\x20-\x7e]*$/.test(s) ? ok(s) : err({ kind: "chars", bad: s });

const validateUsername = flow(
  (raw: string) => raw.trim(),
  requireMin(3),
  flatMap(requireAscii),
  mapErr((e): TooShortError | CharsError => (e.kind === "len" ? { kind: "too_short", min: e.min } : e)),
);
// (raw: string) => Result<string, TooShortError | CharsError>
```

`requireMin(3)` is a curried factory — `flow` strings it into the pipeline alongside `requireAscii`. Re-tagging stays on the error track, so it is `mapErr`; reach for `recover` only when a failure can turn back into a value (recipes [8](#8-conditional-recovery-with-recover-handle-some-kinds-propagate-the-rest) and [9](#9-pure-error-unification-no-lookback-recover)).

---

## 7. `tryGen` escape hatch for branchy logic

When intermediate values are reused and a branch depends on them, a `flatMap` chain gets awkward. Put that one step in a named `tryGen` function and keep the rest in `flow`.

```ts
import { err, flatMap, flow, mapErr, ok, type Result } from "@onrails/result";
import { tryGen } from "@onrails/result/try-gen";

type User = { id: string };
type AclUser = User & { roles: string[] };
type AclError = { kind: "acl" };
type DbError = { kind: "db" };
type Banned = { kind: "banned"; id: string };
declare const parseUser: (raw: string) => Result<User, { kind: "parse" }>;
declare const enrichWithAcl: (u: User) => Result<AclUser, AclError>;
declare const persistSync: (u: AclUser) => Result<AclUser, DbError>;

const admit = (user: User): Result<{ user: AclUser; admin: boolean }, AclError | DbError | Banned> =>
  tryGen(function* ($) {
    const acl = yield* $(enrichWithAcl(user));           // unwrap or short-circuit
    if (acl.roles.includes("banned")) return err({ kind: "banned", id: user.id });
    const saved = yield* $(persistSync(acl));
    return ok({ user: saved, admin: acl.roles.includes("admin") });
  });

const ingest = flow(
  parseUser,
  flatMap(admit),
  mapErr((e) => ({ kind: "ingest" as const, cause: e })),
);
```

Each `yield* $(...)` adds its error type to the inferred `E`. The annotation on `admit` is for readers, not for the compiler. The older arrow form (`tryGen(() => { const acl = $(...) })`) infers `E` only from the values you `return`; annotate it.

`tryGen` is a sync island. Use it when:
- The same intermediate value is referenced three or more times.
- Conditional branching makes the `flatMap` chain feel inverted.
- You want `?`-style early returns without method-chaining.

Use `pipe` everywhere else — it composes better and reads top-to-bottom. A linear chain (each value used once, no branch) belongs in `flow(parseUser, flatMap(enrichWithAcl), flatMap(persistSync))`, not in `tryGen`.

---

## 8. Conditional recovery with `recover`: handle some kinds, propagate the rest

`recover` is the error-track bind. Recover only the kinds you can handle; pass the rest through.

```ts
import { err, type Result } from "@onrails/result";

type Body = { byteLength: number };
type NetworkError = { kind: "network"; retryable: boolean };
type RateLimit    = { kind: "rate_limit"; retryAfter: number };
type Fatal        = { kind: "fatal";  message: string };

declare const fetchSync: (url: string) => Result<Body, NetworkError | RateLimit | Fatal>;

const fetchRetryOnce = (url: string) =>
  fetchSync(url).recover((e) =>
    // only retryable network errors do work; everything else bubbles up
    e.kind === "network" && e.retryable ? fetchSync(url) : err(e),
  );
// Result<Body, NetworkError | RateLimit | Fatal>
```

This retries once, at once. For several attempts with a delay between them, see [recipe 21](#21-retry-with-backoff).

---

## 9. Pure error unification (no-lookback recover)

When `recover` only inspects the error, the whole pipeline collapses into one `flow`. The resulting function's input type infers from the first step.

```ts
import { flow } from "@onrails/result/pipe";
import { recover, err, ok, type Result } from "@onrails/result";

type Body = { byteLength: number };
type NetworkError = { kind: "network"; retryable: boolean };
type Fatal        = { kind: "fatal"; message: string };

declare const fetchSync: (url: string) => Result<Body, NetworkError | Fatal>;
declare const emptyBody: Body;

const fetchOrEmpty = flow(
  fetchSync,
  recover((e) =>
    e.kind === "fatal" ? err(e) : ok(emptyBody),
  ),
);
// (url: string) => Result<Body, Fatal>
```

The error union narrows automatically — `NetworkError` is absorbed into the Ok track, only `Fatal` remains.

---

## 10. Strategy-parametrised flows (closure ladder)

When `recover` needs configuration, take it on the *outer* factory. The inner `flow` still composes point-free over the data.

```ts
import { flow } from "@onrails/result/pipe";
import { map, recover, ok, err, type Result } from "@onrails/result";

type Body = { byteLength: number };
type FetchError = { kind: "network" } | { kind: "fatal"; message: string };

declare const fetchSync: (url: string) => Result<Body, FetchError>;
declare const emptyBody: Body;

type FetchConfig = {
  readonly fallback?: Body;
  readonly propagate: (e: FetchError) => boolean;
};

const fetchWith = (cfg: FetchConfig) =>
  flow(
    fetchSync,
    recover((e) =>
      cfg.propagate(e) || !cfg.fallback ? err(e) : ok(cfg.fallback),
    ),
    map((body) => body.byteLength),
  );

const fetchOrEmpty = fetchWith({ fallback: emptyBody, propagate: (e) => e.kind === "fatal" });
const fetchStrict  = fetchWith({ propagate: () => true });
// both: (url: string) => Result<number, FetchError>
```

Outer closure captures things that don't change per-call (config); the inner `flow` stays point-free over the per-call data (`url`). Best of both.

---

## 11. Composing flows

`flow` is associative — `flow(flow(a, b), c) === flow(a, b, c)`. Break long pipelines into named mini-pipelines and compose them.

```ts
import { flow } from "@onrails/result/pipe";
import { flatMap, map, type Result } from "@onrails/result";

type Validated = { id: string };
type Saved = { id: string; at: number };
type ParseError  = { kind: "parse"; message: string };
type SchemaError = { kind: "schema"; field: string };
type DbError     = { kind: "db"; cause: unknown };

declare const parseJson:      (raw: string)  => Result<unknown, ParseError>;
declare const validateSchema: (x: unknown)   => Result<Validated, SchemaError>;
declare const addTimestamp:   (v: Validated) => Validated & { ts: number };
declare const persist:        (v: Validated & { ts: number }) => Result<Saved, DbError>;

// Result-track mini-pipeline — takes raw, returns Result.
const parseAndValidate = flow(parseJson, flatMap(validateSchema));
// Value-track mini-pipeline — takes Ok value, returns Result. Lifted by `flatMap`.
const enrichAndPersist = flow(addTimestamp, persist);

const ingest = flow(parseAndValidate, flatMap(enrichAndPersist));
// (raw: string) => Result<Saved, ParseError | SchemaError | DbError>
```

Each sub-flow has a clear purpose; the top-level `ingest` reads as a sentence. Errors union automatically through `flatMap`'s `E | F` rule.

---

## 12. Async pipelines via `ResultAsync` composition

`@onrails/result/async` holds data-last twins of the `ResultAsync` methods, so an async pipeline composes with `flow` the same way a sync one does.

```ts
import { flow } from "@onrails/result/pipe";
import * as RA from "@onrails/result/async";
import { type ResultAsync } from "@onrails/result";

type Profile = { id: string; name: string };
type Metrics = { score: number };
type Summary = { name: string; score: number };

declare const fetchProfile: (id: string) => ResultAsync<Profile, Error>;
declare const fetchMetrics: (p: Profile) => ResultAsync<Metrics, Error>;
declare const formatSummary: (p: Profile, m: Metrics) => Summary;

const loadSummary = flow(
  fetchProfile,
  RA.flatMap((profile: Profile) => fetchMetrics(profile).map((metrics) => formatSummary(profile, metrics))),
);
// (id: string) => ResultAsync<Summary, Error>
```

`profile` is reused after `fetchMetrics`, so that step keeps one closure. When more steps need earlier values, switch to the [`Railway` builder](#13-railway-workflow-pipelines-named-context-builder): each value gets a name in the context instead of a nesting level.

---

## 13. Railway workflow pipelines (named-context builder)

Use the `Railway` builder from `@onrails/result/railway` to build a multi-step async pipeline with named context fields. If any step is async, the entire pipeline resolves to a `ResultAsync`.

```ts
import { Railway } from "@onrails/result/railway";
import { type ResultAsync } from "@onrails/result";

type Dashboard = { title: string };
type Profile = { name: string };

declare const IdSchema: { parse: (x: unknown) => string };
declare const fetchProfile: (id: string) => Promise<Profile>;
declare const toError: (e: unknown) => Error;

const loadDashboard = (rawId: unknown): ResultAsync<Dashboard, Error> =>
  Railway.fromSync("id", () => IdSchema.parse(rawId), toError)
    .fromPromise("profile", ({ id }) => fetchProfile(id), toError)
    .derive("title", ({ profile }) => profile.name.toUpperCase())
    .select(({ title }) => ({ title }));
```

Every step reads name-first (`fromSync("id", …)`, `fromPromise("profile", …)`, `derive("title", …)`) so the field names line up at the left edge, and each step's callback sees the fully-typed context accumulated so far — no manual context annotations needed.

---

## 14. Hand-off to TanStack Query (rejecting `Promise`)

TanStack Query, SWR and React Router loaders expect a `Promise` that **rejects** on failure. `await ra` never rejects, so use `rejectOnErr` from `@onrails/result/extra` as the one exit from the railway. Call it in the `queryFn` / `mutationFn` only, not inside your domain functions.


```ts
import { type ResultAsync } from "@onrails/result";
import { rejectOnErr } from "@onrails/result/extra";

type User = { id: string; name: string };
type LoadError = { kind: "not_found" } | { kind: "network"; cause: unknown };

declare const loadUser: (id: string) => ResultAsync<User, LoadError>;
declare const saveUser: (user: User) => ResultAsync<User, LoadError>;
declare const useQuery: <T, E>(opts: { queryKey: unknown[]; queryFn: () => Promise<T> }) => { data?: T; error: E | null };
declare const useMutation: <T, V>(opts: { mutationFn: (v: V) => Promise<T> }) => unknown;

const query = useQuery<User, LoadError>({
  queryKey: ["user", "u1"],
  queryFn: () => rejectOnErr(loadUser("u1")),
});
// query.error: LoadError | null — the Err value, unchanged

useMutation({ mutationFn: (user: User) => rejectOnErr(saveUser(user)) });
```


The `Err` value becomes the rejection reason as-is, so `query.error` is your tagged error, not a wrapped `Error`. TanStack Query types `error` as `Error` by default. Pass `E` as the second type argument (as above), or register it globally with `Register.defaultError`. `rejectOnErr` is not an `unwrap*` call, so the `no-unsafe-unwrap` lint rules do not flag it.

---

## 15. One step at a time, keep going on failure (`traverseSeq` / `foldSeq`)

`ResultAsync.combine` takes carriers that have already started and stops at the first `Err`. When steps must run **in turn** (two at once collide, or a step reads what the step before it produced) and a failed step must not stop the rest, use `traverseSeq` or `foldSeq`. Both take sync or async iterables.


```ts
import { foldSeq, traverseSeq, type ResultAsync } from "@onrails/result";

type StateError = { kind: "refused"; id: number };
type Anchor = { id: string };
type AddError = { kind: "missing"; id: string };

declare const changeState: (id: number) => ResultAsync<"done", StateError>;
declare const addTopic: (bookId: string, id: string, after: Anchor | null) => ResultAsync<void, AddError>;
declare const topicPages: () => AsyncIterable<string>;

// Move each object in turn; report the ids that were refused.
const refused = traverseSeq([1, 2, 3], changeState).map(({ failed }) => failed.map((f) => f.item));
// ResultAsync<number[], never>

// Add each topic after the last one that was added; a failed add keeps the anchor.
const added = foldSeq(topicPages(), null as Anchor | null, (after, id) =>
  addTopic("book-1", id, after).map((): Anchor => ({ id })),
).map(({ failed }) => ({ missing: failed.length }));
// ResultAsync<{ missing: number }, never>
```


The carrier never fails (`E = never`): each failure is data in `failed`, with the item it ran on. A step that throws is a defect, so wrap throwing calls in `tryAsync`.

---

## 16. Iterables in, `Maybe` / `Result` out

Native iterators and Iterator Helpers stay lazy; the aggregation helpers accept any `Iterable`, so there is no need to spread into an array first. Lookups that can miss return `Maybe`, since "no element" is expected absence.


```ts
import { combine, type Result } from "@onrails/result";
import { find, head, last, unwrapOr } from "@onrails/maybe";

type Row = { id: string; deleted: boolean };
type ParseError = { kind: "parse"; line: number };

declare const rows: Map<string, Row>;
declare const lines: () => Generator<string>;
declare const parseLine: (line: string, n: number) => Result<Row, ParseError>;

const firstLive = find(rows.values(), (r) => !r.deleted);   // Maybe<Row>
const newest = last(rows.keys());                            // Maybe<string>
const label = unwrapOr(head(rows.keys()), "none");           // string

function* parsed(): Generator<Result<Row, ParseError>> {
  let n = 0;
  for (const line of lines()) yield parseLine(line, ++n);
}
const all = combine(parsed());   // Result<Row[], ParseError>: stops reading at the first bad line
```


`combine` and `allOk` stop pulling at the first `Err`; `find` and `head` stop at the first hit. `last` walks the whole iterable unless it is an array.

---

## 17. Report every failure, not just the first (`validateAll` / `validateTuple`)

`combine` stops at the first `Err`, which suits a pipeline. A form needs every problem at once, so the user can fix them all in one pass. `validateTuple` runs every check, keeps the `Ok` tuple shape, and collects every failure.

<p align="center"><img src="../../apps/docs/public/illustrations/combine-vs-validate.svg" width="624" alt="combine reads inputs in order and stops at the first Err. validateAll reads every input and collects all errors."></p>

```ts
import { err, ok, validateTuple, type Result } from "@onrails/result";

type FieldError = { field: string; message: string };
type Signup = { email: string; age: number; name: string };

const email = (raw: string): Result<string, FieldError> =>
  raw.includes("@") ? ok(raw) : err({ field: "email", message: "must contain @" });
const age = (raw: string): Result<number, FieldError> =>
  /^\d+$/.test(raw) ? ok(Number(raw)) : err({ field: "age", message: "must be a number" });
const name = (raw: string): Result<string, FieldError> =>
  raw.trim() ? ok(raw.trim()) : err({ field: "name", message: "required" });

const parseSignup = (form: Record<"email" | "age" | "name", string>) =>
  validateTuple([email(form.email), age(form.age), name(form.name)]).map(
    ([email, age, name]): Signup => ({ email, age, name }),
  );
// Result<Signup, readonly FieldError[]>
```

`validateAll` is the same for a homogeneous iterable. Pass a `combineErrors` function to either one to fold the failures into a single `E` instead of an array.

---

## 18. Leave the railway at the edge (`@onrails/pattern`)

Domain code returns `ResultAsync<T, AppError>`. The HTTP handler is the one place that turns it into a response. `match(...).exhaustive()` from `@onrails/pattern` fails to compile when a new error kind has no branch.

```ts
import { match } from "@onrails/pattern";
import { type ResultAsync } from "@onrails/result";

type AppError =
  | { kind: "auth"; reason: string }
  | { kind: "not_found"; id: string }
  | { kind: "db"; cause: unknown };
type User = { id: string; name: string };
declare const loadUser: (id: string) => ResultAsync<User, AppError>;

const toResponse = (e: AppError): Response =>
  match(e)
    .with({ kind: "auth" }, () => new Response(null, { status: 401 }))
    .with({ kind: "not_found" }, ({ id }) => Response.json({ missing: id }, { status: 404 }))
    .with({ kind: "db" }, () => new Response(null, { status: 503 }))
    .exhaustive();

const getUser = (id: string): Promise<Response> =>
  loadUser(id).match((user) => Response.json(user), toResponse);
```

`.match` settles the railway into one plain value, so nothing downstream sees a `Result`. Keep the mapping in one function at the edge, not spread across domain code.

---

## 19. Carriers across a wire (`Result.from` / `Maybe.from`)

`ok`, `err`, `some` and `none` keep their methods on a shared prototype. `JSON.parse`, `structuredClone` and `postMessage` copy only the data (`_tag`, `value`, `error`), so the copy has no `.map`. Lift it back with `Result.from` or `Maybe.from` where it comes in.

```ts
import { Result, type ResultData } from "@onrails/result";
import { Maybe, fromNullable, some } from "@onrails/maybe";

type User = { id: string; name: string };
type LoadError = { kind: "network" } | { kind: "not_found" };
declare const cache: Map<string, string>;
declare const worker: Worker;

const save = (key: string, r: Result<User, LoadError>) => cache.set(key, JSON.stringify(r));

const load = (key: string): Maybe<Result<User, LoadError>> =>
  fromNullable(cache.get(key)).map((raw) =>
    Result.from(JSON.parse(raw) as ResultData<User, LoadError>),
  );

worker.postMessage(some({ id: "u1", name: "Ada" }));       // arrives as plain data
const copy = Maybe.from(structuredClone(some(1))).map((n) => n + 1);   // Maybe<number>
```

`Result.from` checks only `_tag`. Use it for data your own code wrote; validate untrusted input with a schema first. A `_tag` it does not know is a defect: `Result.from` throws `TypeError`.

---

## 20. Testing railway code

`unwrapOk` / `unwrapErr` return the value, or throw the carried error or value on the wrong branch, so the test fails and shows it. To hold a component in a loading state, return `ResultAsync.never()`; it never settles, and nor does anything chained on it.

```ts
import { ResultAsync, err, ok, unwrapErr, unwrapOk, type Result } from "@onrails/result";

type User = { id: string; name: string };
type LoadError = { kind: "network" } | { kind: "not_found" };
declare const parseUser: (raw: string) => Result<User, { kind: "parse" }>;
declare const render: (load: () => ResultAsync<User, LoadError>) => { status: string };
// your test runner:
declare const it: (name: string, fn: () => void | Promise<void>) => void;
declare const expect: (value: unknown) => { toBe: (v: unknown) => void; toEqual: (v: unknown) => void };

it("parses a user", () => {
  expect(unwrapOk(parseUser('{"id":"u1","name":"Ada"}')).name).toBe("Ada");
  expect(unwrapErr(parseUser("{")).kind).toBe("parse");
});

it("shows each state", () => {
  expect(render(() => ResultAsync.never()).status).toBe("loading");
  expect(render(() => ResultAsync.err({ kind: "not_found" })).status).toBe("missing");
  expect(render(() => ResultAsync.ok({ id: "u1", name: "Ada" })).status).toBe("ready");
});

it("compares carriers by value", () => {
  expect(ok(1)).toEqual(ok(1));
  expect(err("x")).toEqual(err("x"));
});
```

The lint plugins flag `unwrapOk` / `unwrapErr` outside test files. Never cast a bare `new Promise(() => {})` to a `ResultAsync`: it compiles, but the code under test calls `.map` on it and fails.

---

## 21. Retry with backoff

A `ResultAsync` runs once and keeps its result, so awaiting it again replays the same failure. Retry a **factory** that builds a fresh one each time, and retry only the errors that can pass.

```ts
import { ResultAsync } from "@onrails/result";

type FetchError = { kind: "network" } | { kind: "rate_limit" } | { kind: "not_found" };
type User = { id: string; name: string };
declare const fetchUser: (id: string) => ResultAsync<User, FetchError>;

const wait = (ms: number) =>
  ResultAsync.fromSafePromise<void>(new Promise((resolve) => setTimeout(resolve, ms)));

type RetryPolicy<E> = { attempts: number; delayMs: number; retryable: (e: E) => boolean };

const retry = <T, E>(run: () => ResultAsync<T, E>, policy: RetryPolicy<E>): ResultAsync<T, E> =>
  run().recover((e) =>
    policy.attempts > 1 && policy.retryable(e)
      ? wait(policy.delayMs).flatMap(() =>
          retry(run, { ...policy, attempts: policy.attempts - 1, delayMs: policy.delayMs * 2 }),
        )
      : ResultAsync.err<T, E>(e),
  );

const getUser = (id: string) =>
  retry(() => fetchUser(id), {
    attempts: 3,
    delayMs: 200,
    retryable: (e) => e.kind !== "not_found",
  });
// ResultAsync<User, FetchError>: waits 200 ms, then 400 ms, then gives up
```

The last failure is returned as is, so callers still see the real error kind.

---

## 22. Concurrent named loads (`Railway.parallel`)

Recipe 5 runs loads concurrently and destructures a tuple. In a `Railway`, `parallel` does the same with names: each branch reads the context so far, and its value lands under its key.

```ts
import { type ResultAsync } from "@onrails/result";
import { Railway } from "@onrails/result/railway";

type User = { id: string; teamId: string };
type Team = { name: string };
type Post = { title: string };
type LoadError = { kind: "network" } | { kind: "not_found" };
declare const loadUser: (id: string) => ResultAsync<User, LoadError>;
declare const loadTeam: (teamId: string) => ResultAsync<Team, LoadError>;
declare const loadPosts: (userId: string) => ResultAsync<Post[], LoadError>;

const loadProfilePage = (id: string) =>
  Railway.fromAsync("user", () => loadUser(id))
    .parallel({
      team: ({ user }) => loadTeam(user.teamId),
      posts: ({ user }) => loadPosts(user.id),
    })
    .select(({ user, team, posts }) => ({ id: user.id, team: team.name, postCount: posts.length }));
// ResultAsync<{ id: string; team: string; postCount: number }, LoadError>
```

`team` and `posts` both need `user`, so they wait for it, then run at the same time. The workflow waits for every branch; if more than one fails, the error is the first in key order.

---

## When NOT to go point-free

Pipelines should read top-to-bottom and each step should do one obvious thing. Reach for `pipe` when:

- ≥ 3 sequential steps.
- Each step has a clear *what*, not a clever *how*.
- Errors compose cleanly via `mapErr` / `recover`.

Avoid point-free when:

- The pipeline branches on the value mid-flight in non-obvious ways — use `tryGen` or `Railway` for named context.
- A single step needs three different references to the same intermediate value — name it with `flatMap((x) => { ... })` and stop pretending it's anonymous.
- TypeScript inference gets noisy (multiple `as const` casts mid-chain). Either annotate the carrier type, or revert that step to a named one-shot.

The dual-form lets you mix both — start point-free, drop to a named step when clarity beats compression.

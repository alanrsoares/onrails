import { dual } from "./internal/dual.js";
import { newNone, newSome } from "./internal/proto.js";

/**
 * Tagged optional value — a discriminated union over `_tag` where absence
 * (`None`) is an expected outcome, not a failure. Construct with {@link some} /
 * {@link none}, narrow with {@link isSome} / {@link isNone}, and collapse with
 * {@link match}.
 *
 * @example
 * ```ts
 * function findUser(id: string): Maybe<User> {
 *   return fromNullable(db.users.get(id));
 * }
 * ```
 */
export type Maybe<T> = MaybeData<T> & MaybeMethods<T>;

/**
 * Plain-data shape of a {@link Maybe}: what `JSON.parse`, `structuredClone`
 * and `postMessage` hand back. It has no methods; lift it with `Maybe.from`.
 */
export type MaybeData<T> = { readonly _tag: "Some"; readonly value: T } | { readonly _tag: "None" };

/**
 * Methods every live {@link Maybe} carries on its (non-enumerable) prototype.
 * Core semantics, mirroring `ResultMethods`: `tap` does not swallow throws.
 */
export interface MaybeMethods<T> {
  /** Transform the `Some` value; `None` passes through. */
  map<U>(fn: (value: T) => U): Maybe<U>;
  /** Canonical bind; short-circuits on `None`. */
  flatMap<U>(fn: (value: T) => Maybe<U>): Maybe<U>;
  /** Alias of {@link MaybeMethods.flatMap}. */
  andThen<U>(fn: (value: T) => Maybe<U>): Maybe<U>;
  /** Fold both branches into one value. */
  match<U>(onSome: (value: T) => U, onNone: () => U): U;
  /** The `Some` value, or `defaultValue` on `None`. */
  unwrapOr<U>(defaultValue: U): T | U;
  /** Observe the `Some` value, pass the maybe through. */
  tap(fn: (value: T) => void): Maybe<T>;
  /** Observe `None`, pass the maybe through. */
  tapNone(fn: () => void): Maybe<T>;
  /** On `None`, run the fallback; `Some` passes through. */
  orElse<U>(fn: () => Maybe<U>): Maybe<T | U>;
  /** Keep `Some` only when `pred` holds; a type guard narrows `T`. */
  filter<S extends T>(pred: (value: T) => value is S): Maybe<S>;
  filter(pred: (value: T) => boolean): Maybe<T>;
}

/** The `Some` branch of a {@link Maybe} — a present value tagged `"Some"`. */
export type Some<T> = Extract<Maybe<T>, { _tag: "Some" }>;

/** The `None` branch of a {@link Maybe} — expected absence, tagged `"None"`. */
export type None = Extract<Maybe<never>, { _tag: "None" }>;

/**
 * Lifts a value into the `Some` branch.
 *
 * @example
 * ```ts
 * const m = some(1);   // Maybe<number>
 * ```
 */
export const some = <T>(value: T): Maybe<T> => newSome(value);

/**
 * Fantasy Land `pure` — alias of {@link some}. One lift name shared across
 * the trio (`of` / `Result.of` / `ResultAsync.of`) for generic and FL-style
 * code.
 *
 * @example
 * ```ts
 * const m = of(1);   // Maybe<number> — identical to some(1)
 * ```
 */
export const of = some;

/**
 * The `None` value — represents expected absence. Not a failure.
 *
 * @example
 * ```ts
 * const cached: Maybe<User> = cache.has(id) ? fromNullable(cache.get(id)) : none();
 * ```
 */
export const none = <T = never>(): Maybe<T> => newNone<T>();

/**
 * Value-side companion of the {@link Maybe} type. `from` lifts plain data back
 * into a live `Maybe` at every deserialization sink (`JSON.parse`,
 * `structuredClone`, `postMessage`, Redux rehydration). It trusts the shape,
 * but an unknown `_tag` is a defect and throws a `TypeError` rather than
 * silently becoming `None`.
 *
 * @example
 * ```ts
 * const live = Maybe.from<number>(JSON.parse(JSON.stringify(some(1))));
 * live.map((n) => n + 1);
 * ```
 */
export const Maybe = {
  from: <T>(data: MaybeData<T>): Maybe<T> => {
    if (data._tag === "Some") return newSome(data.value);
    if (data._tag === "None") return newNone<T>();
    throw new TypeError(`Maybe.from: unknown _tag ${String((data as { _tag?: unknown })._tag)}`);
  },
} as const;

/**
 * Type-narrowing predicate: returns `true` when the value is `Some`.
 *
 * @example
 * ```ts
 * if (isSome(m)) {
 *   console.log(m.value);   // narrowed to Some branch
 * }
 * ```
 */
export const isSome = <T>(maybe: Maybe<T>): maybe is Some<T> => maybe._tag === "Some";

/**
 * Type-narrowing predicate: returns `true` when the value is `None`.
 *
 * @example
 * ```ts
 * if (isNone(fromNullable(user))) {
 *   return redirect("/login");   // narrowed to None branch
 * }
 * ```
 */
export const isNone = <T>(maybe: Maybe<T>): maybe is None => maybe._tag === "None";

/**
 * Lift a nullable value into `Maybe<T>` — `null` and `undefined` become
 * `None`; anything else becomes `Some`.
 *
 * @example
 * ```ts
 * fromNullable(cache.get(key));   // Maybe<V>
 * fromNullable(null);             // None
 * ```
 */
export const fromNullable = <T>(value: T | null | undefined): Maybe<T> =>
  value == null ? none<T>() : some(value);

// ─────────────────────────────────────────────────────────────────────────────
// Dual-form helpers — each accepts either shape:
//   data-first: `map(maybe, fn)`
//   curried:    `map(fn)(maybe)`
// ─────────────────────────────────────────────────────────────────────────────

const mapImpl = <T, U>(maybe: Maybe<T>, fn: (value: T) => U): Maybe<U> =>
  isSome(maybe) ? some(fn(maybe.value)) : none<U>();

/**
 * Transform the `Some` value, passing `None` through unchanged. Dual-form.
 *
 * @example
 * ```ts
 * map(some(2), (n) => n * 3);                      // Some 6 — data-first
 * pipe(fromNullable(input), map((s) => s.trim())); // curried
 * ```
 */
export const map: {
  <T, U>(maybe: Maybe<T>, fn: (value: T) => U): Maybe<U>;
  <T, U>(fn: (value: T) => U): (maybe: Maybe<T>) => Maybe<U>;
} = dual(2, mapImpl);

const flatMapImpl = <T, U>(maybe: Maybe<T>, fn: (value: T) => Maybe<U>): Maybe<U> =>
  isSome(maybe) ? fn(maybe.value) : none<U>();

/**
 * Canonical bind for `Maybe`. Chains a `Maybe`-returning step;
 * short-circuits on `None`. Dual-form.
 *
 * @example
 * ```ts
 * flatMap(fromNullable(user), (u) =>
 *   u.active ? some(u) : none(),
 * );
 * ```
 */
export const flatMap: {
  <T, U>(maybe: Maybe<T>, fn: (value: T) => Maybe<U>): Maybe<U>;
  <T, U>(fn: (value: T) => Maybe<U>): (maybe: Maybe<T>) => Maybe<U>;
} = dual(2, flatMapImpl);

/**
 * Neverthrow-compat alias of {@link flatMap} — same dual-form shape. Prefer
 * {@link flatMap} as the canonical name; reach for `andThen` only when porting
 * neverthrow code or matching its vocabulary.
 *
 * @example
 * ```ts
 * andThen(fromNullable(user), (u) =>
 *   u.active ? some(u) : none(),
 * );
 * ```
 */
export const andThen = flatMap;

const matchImpl = <T, U>(maybe: Maybe<T>, onSome: (value: T) => U, onNone: () => U): U =>
  isSome(maybe) ? onSome(maybe.value) : onNone();

/**
 * Terminal collapse — fold both branches into a single value. Positional,
 * dual-form. Same shape as `Result.match` for sibling consistency.
 *
 * For files that also import `match` from `ts-pattern`, use a namespace
 * import (`import * as Maybe from "@onrails/maybe"` → `Maybe.match`) to
 * dissolve the collision.
 *
 * @example
 * ```ts
 * const greeting = match(
 *   fromNullable(user),
 *   (u) => `hello ${u.name}`,
 *   () => "hello guest",
 * );
 * ```
 */
export const match: {
  <T, U>(maybe: Maybe<T>, onSome: (value: T) => U, onNone: () => U): U;
  <T, U>(onSome: (value: T) => U, onNone: () => U): (maybe: Maybe<T>) => U;
} = dual(3, matchImpl);

const unwrapOrImpl = <T, U>(maybe: Maybe<T>, defaultValue: U): T | U =>
  isSome(maybe) ? maybe.value : defaultValue;

export const unwrapOr: {
  <T, U>(maybe: Maybe<T>, defaultValue: U): T | U;
  <U>(defaultValue: U): <T>(maybe: Maybe<T>) => T | U;
} = dual(2, unwrapOrImpl);

/**
 * Unwraps the `Some` value or throws if the value is `None`.
 *
 * @throws when the value is None — assertion-tier; use {@link match} / {@link unwrapOr} in business logic.
 * Allowed in `*.spec.ts` / `*.test.ts`; flagged elsewhere by the plugins.
 *
 * @example
 * ```ts
 * expect(unwrap(parseUser(raw))).toEqual(expected);
 * ```
 */
export const unwrap = <T>(maybe: Maybe<T>): T => {
  if (maybe._tag === "None") {
    throw new Error("Called unwrap on None");
  }
  return maybe.value;
};

/**
 * Drop every `None` and collect the remaining `Some` values into an array.
 *
 * @example
 * ```ts
 * compact([some(1), none(), some(2)]);    // [1, 2]
 * ```
 */
export const compact = <T>(maybes: Iterable<Maybe<T>>): T[] => {
  const out: T[] = [];
  for (const m of maybes) {
    if (isSome(m)) {
      out.push(m.value);
    }
  }
  return out;
};

/**
 * Map each item to `Maybe`, drop `None`, collect the rest. One pass over any
 * iterable.
 *
 * @example
 * ```ts
 * compactMap(rawRows, (row) =>
 *   row.deletedAt ? none() : some(row.id),
 * );
 * // string[]
 * ```
 */
export const compactMap = <T, U>(items: Iterable<T>, fn: (item: T) => Maybe<U>): U[] => {
  const out: U[] = [];
  for (const item of items) {
    const m = fn(item);
    if (isSome(m)) out.push(m.value);
  }
  return out;
};

/**
 * First element of an iterable, or `None` when it is empty. Pulls one element
 * only.
 *
 * @example
 * ```ts
 * head([3, 4]);        // Some(3)
 * head(new Set());     // None
 * ```
 */
export const head = <T>(items: Iterable<T>): Maybe<T> => {
  for (const item of items) return some(item);
  return none<T>();
};

/**
 * Last element of an iterable, or `None` when it is empty. Reads arrays by
 * index; walks any other iterable to the end.
 *
 * @example
 * ```ts
 * last([3, 4]);   // Some(4)
 * last([]);       // None
 * ```
 */
export const last = <T>(items: Iterable<T>): Maybe<T> => {
  if (Array.isArray(items))
    return items.length > 0 ? some(items[items.length - 1] as T) : none<T>();
  let found = none<T>();
  for (const item of items) found = some(item);
  return found;
};

const atImpl = <T>(items: readonly T[], index: number): Maybe<T> => {
  const i = index < 0 ? items.length + index : index;
  // Index check, not a nullish check: an element may itself be `undefined`.
  return Number.isInteger(i) && i >= 0 && i < items.length ? some(items[i] as T) : none<T>();
};

/**
 * Element at `index`, or `None` when out of range. A negative index counts
 * from the end, as `Array.prototype.at`. An element that is `undefined` is
 * still `Some(undefined)`.
 *
 * @example
 * ```ts
 * at(["a", "b"], -1);   // Some("b")
 * at(["a", "b"], 5);    // None
 * pipe(rows, at(0));    // curried
 * ```
 */
export const at: {
  <T>(items: readonly T[], index: number): Maybe<T>;
  (index: number): <T>(items: readonly T[]) => Maybe<T>;
} = dual(2, atImpl);

const findImpl = <T>(items: Iterable<T>, pred: (item: T) => boolean): Maybe<T> => {
  for (const item of items) if (pred(item)) return some(item);
  return none<T>();
};

/**
 * First element that matches `pred`, or `None`. Stops at the first match. A
 * type-guard predicate narrows the result.
 *
 * @example
 * ```ts
 * find(users, (u) => u.id === id);                   // Maybe<User>
 * find(events, (e): e is Click => e.type === "click"); // Maybe<Click>
 * ```
 */
export const find: {
  <T, S extends T>(items: Iterable<T>, pred: (item: T) => item is S): Maybe<S>;
  <T>(items: Iterable<T>, pred: (item: T) => boolean): Maybe<T>;
  <T, S extends T>(pred: (item: T) => item is S): (items: Iterable<T>) => Maybe<S>;
  <T>(pred: (item: T) => boolean): (items: Iterable<T>) => Maybe<T>;
} = dual(2, findImpl);

/**
 * `flatMap(fromNullable(value), fn)` — lift a nullable then bind through
 * a `Maybe`-returning step. Convenient for chaining lookups.
 *
 * @example
 * ```ts
 * optional(rawId, (id) => fromNullable(cache.get(id)));
 * ```
 */
export const optional = <T, U>(value: T | null | undefined, fn: (value: T) => Maybe<U>): Maybe<U> =>
  flatMapImpl(fromNullable(value), fn);

const tapImpl = <T>(maybe: Maybe<T>, fn: (value: T) => void): Maybe<T> => {
  if (isSome(maybe)) fn(maybe.value);
  return maybe;
};

/**
 * Run a side effect on the `Some` value, pass the `Maybe` through unchanged.
 * `None` is a no-op. Mirrors `tap` from `@onrails/result`. Dual-form.
 *
 * @example
 * ```ts
 * tap(some(2), (n) => console.log(n));               // logs 2, returns Some 2
 * pipe(fromNullable(row), tap((r) => sink.push(r))); // curried — collect on Some
 * ```
 */
export const tap: {
  <T>(maybe: Maybe<T>, fn: (value: T) => void): Maybe<T>;
  <T>(fn: (value: T) => void): (maybe: Maybe<T>) => Maybe<T>;
} = dual(2, tapImpl);

const tapNoneImpl = <T>(maybe: Maybe<T>, fn: () => void): Maybe<T> => {
  if (isNone(maybe)) fn();
  return maybe;
};

/**
 * Run a side effect when the `Maybe` is `None`, pass it through unchanged.
 * `Some` is a no-op. The `None`-side mirror of {@link tap}. Dual-form.
 *
 * @example
 * ```ts
 * tapNone(none(), () => metrics.miss());              // runs effect, returns None
 * pipe(fromNullable(hit), tapNone(() => metrics.miss())); // curried
 * ```
 */
export const tapNone: {
  <T>(maybe: Maybe<T>, fn: () => void): Maybe<T>;
  <T>(fn: () => void): (maybe: Maybe<T>) => Maybe<T>;
} = dual(2, tapNoneImpl);

const orElseImpl = <T, U>(maybe: Maybe<T>, fn: () => Maybe<U>): Maybe<T | U> =>
  isSome(maybe) ? maybe : fn();

/**
 * Run a fallback on `None`; `Some` passes through and the fallback does not
 * run. Chains lookups. Dual-form.
 *
 * @example
 * ```ts
 * orElse(fromCache(id), () => fromDisk(id));      // data-first
 * pipe(fromCache(id), orElse(() => fromDisk(id))); // curried
 * ```
 */
export const orElse: {
  <T, U>(maybe: Maybe<T>, fn: () => Maybe<U>): Maybe<T | U>;
  <U>(fn: () => Maybe<U>): <T>(maybe: Maybe<T>) => Maybe<T | U>;
} = dual(2, orElseImpl);

const filterImpl = <T>(maybe: Maybe<T>, pred: (value: T) => boolean): Maybe<T> =>
  isSome(maybe) && !pred(maybe.value) ? none<T>() : maybe;

/**
 * Keep a `Some` only when `pred` holds; otherwise `None`. `None` passes
 * through. A type-guard predicate narrows the result. Dual-form.
 *
 * @example
 * ```ts
 * filter(some(4), (n) => n > 3);                          // Some(4)
 * filter(fromNullable(user), (u): u is Admin => u.admin); // Maybe<Admin>
 * ```
 */
export const filter: {
  <T, S extends T>(maybe: Maybe<T>, pred: (value: T) => value is S): Maybe<S>;
  <T>(maybe: Maybe<T>, pred: (value: T) => boolean): Maybe<T>;
  <T, S extends T>(pred: (value: T) => value is S): (maybe: Maybe<T>) => Maybe<S>;
  <T>(pred: (value: T) => boolean): (maybe: Maybe<T>) => Maybe<T>;
} = dual(2, filterImpl);

const printPayload = (payload: unknown): string => {
  try {
    return JSON.stringify(payload) ?? String(payload);
  } catch {
    // cyclic or non-JSON payload — a debug printer must not throw
    return String(payload);
  }
};

/**
 * Debug printer — renders a maybe as `Some(…)` / `None` for logs. Payloads
 * print as JSON (values are plain data by design); non-JSON payloads fall
 * back to `String(...)`. Mirror of the result package's `show`.
 *
 * @example
 * ```ts
 * show(some(1));   // 'Some(1)'
 * show(none());    // 'None'
 * ```
 */
export const show = <T>(maybe: Maybe<T>): string =>
  isSome(maybe) ? `Some(${printPayload(maybe.value)})` : "None";

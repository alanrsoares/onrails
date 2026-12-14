import { andThen, flatMap, type Maybe, map, match, show, tap, tapNone, unwrapOr } from "./maybe.js";

/**
 * Opt-in dot chaining over a {@link Maybe}.
 *
 * @deprecated Use the methods on `Maybe` directly. Removed in the next major.
 */
export type FluentMaybe<T> = {
  readonly maybe: Maybe<T>;
  map<U>(fn: (value: T) => U): FluentMaybe<U>;
  flatMap<U>(fn: (value: T) => Maybe<U>): FluentMaybe<U>;
  andThen<U>(fn: (value: T) => Maybe<U>): FluentMaybe<U>;
  tap(fn: (value: T) => void): FluentMaybe<T>;
  tapNone(fn: () => void): FluentMaybe<T>;
  match<U>(onSome: (value: T) => U, onNone: () => U): U;

  unwrapOr<U>(defaultValue: U): T | U;
  /** Exit the wrapper — hand back the canonical plain-data maybe. */
  toMaybe(): Maybe<T>;
  /** Debug terminal — `Some(…)` / `None`, same output as {@link show}. */
  toString(): string;
};

/**
 * Wrap a {@link Maybe} for opt-in dot chaining — app-edge sugar. Keep the
 * data-first helpers ({@link map}, {@link flatMap}) in library internals.
 *
 * @deprecated Every live `Maybe` already has these methods: write
 * `m.map(f).match(…)` instead of `fluent(m).map(f).match(…)`. Run
 * `onrails-codemod <dir> --fluent` to rewrite brackets. Removed in the next
 * major (#130).
 *
 * @example
 * ```ts
 * fluent(some(2)).map((n) => n * 3).unwrapOr(0); // 6
 * ```
 */
export const fluent = <T>(maybe: Maybe<T>): FluentMaybe<T> => ({
  maybe,
  map: (fn) => fluent(map(maybe, fn)),
  flatMap: (fn) => fluent(flatMap(maybe, fn)),
  tap: (fn) => fluent(tap(maybe, fn)),
  tapNone: (fn) => fluent(tapNone(maybe, fn)),
  andThen: (fn) => fluent(andThen(maybe, fn)),
  match: (onSome, onNone) => match(maybe, onSome, onNone),

  unwrapOr: (defaultValue) => unwrapOr(maybe, defaultValue),
  toMaybe: () => maybe,
  toString: () => show(maybe),
});

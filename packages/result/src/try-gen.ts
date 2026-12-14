import { mkErr } from "./internal/ctor.js";
import { isErr } from "./result.js";
import type { Result } from "./types.js";

/** Internal control-flow signal — not part of public error types */
class ErrSignal<E> {
  readonly _tag = "ErrSignal" as const;
  constructor(readonly error: E) {}
}

/**
 * Unwraps a {@link Result} inside a {@link tryGen} block — the sync analogue of
 * Rust's `?` operator. On `Ok` it returns the value; on `Err` it short-circuits
 * the enclosing `tryGen`, which returns that `Err`. Only valid inside `tryGen`;
 * prefer {@link flatMap} / `pipe` for long pipelines.
 *
 * @returns the unwrapped `Ok` value
 *
 * @example
 * ```ts
 * const out: Result<number, AError | BError> = tryGen(() => {
 *   const a = yieldResult(parseA());   // unwrap or short-circuit
 *   const b = yieldResult(parseB());
 *   return ok(a + b);
 * });
 * ```
 */
export const yieldResult = <T, E>(result: Result<T, E>): T => {
  if (isErr(result)) {
    throw new ErrSignal(result.error);
  }
  return result.value;
};

/**
 * Terse alias of {@link yieldResult} (mirrors Rust's `?`), for compact
 * {@link tryGen} blocks.
 *
 * @example
 * ```ts
 * const out: Result<number, AError | BError> = tryGen(() => {
 *   const a = $(parseA());
 *   const b = $(parseB());
 *   return ok(a + b);
 * });
 * ```
 */
export const $ = yieldResult;

/** Error carried by a short-circuit signal; `never` for a block that cannot fail early. */
type SignalError<Y> = Y extends ErrSignal<infer E> ? E : never;

/**
 * The `$` that {@link tryGen} hands to a generator block. `yield* $(r)` unwraps
 * `Ok`, or ends the block with that `Err`; each use adds its `E` to the
 * inferred error union.
 */
export type GenUnwrap = <T, E>(result: Result<T, E>) => Generator<ErrSignal<E>, T, unknown>;

function* genUnwrap<T, E>(result: Result<T, E>): Generator<ErrSignal<E>, T, unknown> {
  // `while`, not `if`: narrows to Ok after the loop; tryGen never resumes after an Err
  while (isErr(result)) yield new ErrSignal(result.error);
  return result.value;
}

type Block<T, E> = () => Result<T, E> | Generator<ErrSignal<unknown>, Result<T, E>, unknown>;

const isGenerator = <T, E>(
  out: ReturnType<Block<T, E>>,
): out is Generator<ErrSignal<unknown>, Result<T, E>, unknown> =>
  typeof (out as { next?: unknown }).next === "function";

/**
 * Run a block with early returns on `Err`; returns the final `Result` or the
 * first `Err`.
 *
 * **Generator form (preferred).** The block receives `$`; `yield* $(r)`
 * unwraps `Ok` or short-circuits. Every `$` adds its error type to the
 * inferred `E`, so no annotation is needed.
 *
 * **Arrow form.** The imported {@link $} short-circuits by throwing, so
 * `tryGen` infers `E` only from the values you `return`. Annotate the return
 * type with every error that `$` can produce.
 *
 * @example
 * ```ts
 * const out = tryGen(function* ($) {
 *   const a = yield* $(parseA());
 *   const b = yield* $(parseB());
 *   return ok(a + b);
 * });
 * // Result<number, AError | BError>
 * ```
 */
export const tryGen: {
  <Y extends ErrSignal<unknown>, T, E = never>(
    fn: ($: GenUnwrap) => Generator<Y, Result<T, E>, unknown>,
  ): Result<T, E | SignalError<Y>>;
  <T, E>(fn: () => Result<T, E>): Result<T, E>;
} = <T, E>(fn: ($: GenUnwrap) => ReturnType<Block<T, E>>): Result<T, E> => {
  try {
    const out = fn(genUnwrap);
    if (!isGenerator(out)) return out;
    const step = out.next();
    if (step.done) return step.value;
    const bailed = mkErr<T, E>(step.value.error as E);
    // run the block's `finally` clauses before leaving
    out.return(bailed);
    return bailed;
  } catch (error) {
    if (error instanceof ErrSignal) {
      return mkErr(error.error);
    }
    throw error;
  }
};
